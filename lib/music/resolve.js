"use strict";

const { URL } = require("url");
const { Readable } = require("stream");
const { getLogger } = require("../logger");
const dns = require("dns").promises;
const net = require("net");
const { isBlockedHostname, isPrivateAddress } = require("../remoteImage");
const links = require("./links");
const ytdlp = require("./ytdlp");
const { fetchSpotify } = require("./spotify");
const { searchQuery, displayTitle, rankCandidates } = require("./match");
const { MAX_QUEUE } = require("./queue");

const { isHttpUrl, isYoutubeUrl, isSoundcloudUrl, isSpotifyUrl } = links;
const log = getLogger("MusicResolve");

const DIRECT_EXT = /\.(mp3|ogg|oga|opus|wav|flac|m4a|aac|webm|mp4|mov|mkv)$/i;
const FETCH_TIMEOUT_MS = 15_000;
const YOUTUBE_COOLDOWN_MS = 10 * 60_000;
const SUPPORTED_HINT = "Try a Spotify, YouTube, or SoundCloud link, a direct audio file link, or a song name.";

// After YouTube refuses this host, skip it for a while instead of waiting on every lookup.
let youtubeBlockedUntil = 0;

function musicError(code, detail) {
	const err = new Error(detail || code);
	err.code = code;
	err.detail = detail || null;
	return err;
}

function looksLikeDirectMedia(url) {
	try {
		return DIRECT_EXT.test(new URL(url).pathname);
	} catch {
		return false;
	}
}

function errorText(err) {
	return String(err?.stderr || err?.message || err || "");
}

// Host-wide refusals only. Age gates and one-off timeouts affect a single video.
function isYoutubeBlock(err) {
	return /not a bot|failed to extract any player response|http error 429/i.test(errorText(err));
}

function isAgeRestricted(err) {
	return /confirm your age|age.restricted|inappropriate for some users/i.test(errorText(err));
}

/** Failures where looking for the same song elsewhere is worth a try. */
function canFallBack(err) {
	return isYoutubeBlock(err) || isAgeRestricted(err) || /timed out/i.test(errorText(err));
}

function isPreview(info) {
	const formats = [info.format_id, ...(info.requested_formats || []).map((f) => f.format_id)];
	return formats.some((id) => /preview/i.test(String(id || "")));
}

function friendlyExtractorError(err) {
	const text = errorText(err);
	if (isAgeRestricted(err)) {
		return "That video is age-restricted, so I can't play it. Try a Spotify or SoundCloud link, or search by song name.";
	}
	if (isYoutubeBlock(err) && /youtube/i.test(text)) {
		return "YouTube blocked this host. Try a Spotify or SoundCloud link, or search by song name.";
	}
	if (/unsupported url/i.test(text)) {
		return `I can't play that link. ${SUPPORTED_HINT}`;
	}
	if (/drm/i.test(text)) {
		return `That link is copy-protected, so I can't play it. ${SUPPORTED_HINT}`;
	}
	if (/ffmpeg|ffprobe/i.test(text) && /not found|ENOENT/i.test(text)) {
		return "Playback needs FFmpeg on this host.";
	}
	if (/video unavailable|private video|removed|http error 404/i.test(text)) {
		return "That track is unavailable.";
	}
	return null;
}

function firstEntry(info) {
	if (!info) return null;
	if (Array.isArray(info.entries)) {
		return info.entries.find(Boolean) || null;
	}
	return info;
}

function trackFromInfo(info, requestedBy, source) {
	if (!info) return null;
	const title = info.title || info.fulltitle || info.id || "Unknown track";
	const webpageUrl = info.webpage_url || info.original_url || info.url;
	if (!webpageUrl) return null;
	return {
		title: String(title).slice(0, 200),
		webpageUrl,
		streamUrl: webpageUrl,
		duration: Number.isFinite(info.duration) ? Math.round(info.duration) : null,
		source: source || info.extractor_key || info.extractor || "unknown",
		requestedBy: requestedBy || null,
		direct: false,
		thumbnail: isHttpUrl(info.thumbnail) ? info.thumbnail : null,
	};
}

// Recent yt-dlp metadata, so the video Activity can reuse the lookup.
const INFO_TTL_MS = 30 * 60_000;
const infoCache = new Map();

function rememberInfo(url, info) {
	infoCache.delete(url);
	infoCache.set(url, { info, at: Date.now() });
	while (infoCache.size > 20) infoCache.delete(infoCache.keys().next().value);
}

/** Fresh metadata for a yt-dlp track, reused when it was looked up recently. */
async function trackInfo(url) {
	const cached = infoCache.get(url);
	if (cached && Date.now() - cached.at < INFO_TTL_MS) return cached.info;
	const info = firstEntry(await ytdlp.lookup(url));
	if (info) rememberInfo(url, info);
	return info;
}

async function resolveWithYtDlp(query, requestedBy, source, { allowPreview = true } = {}) {
	let info;
	try {
		info = firstEntry(await ytdlp.lookup(query));
	} catch (err) {
		if (source === "youtube" && isYoutubeBlock(err)) {
			youtubeBlockedUntil = Date.now() + YOUTUBE_COOLDOWN_MS;
		}
		throw err;
	}
	const track = trackFromInfo(info, requestedBy, source);
	if (!track) throw musicError("not_found");
	rememberInfo(track.webpageUrl, info);
	if (source === "youtube") youtubeBlockedUntil = 0;
	if (!allowPreview && isPreview(info)) throw musicError("not_found");
	return track;
}

function searchSources() {
	const sources = [];
	if (Date.now() >= youtubeBlockedUntil) sources.push({ source: "youtube", prefix: "ytsearch" });
	sources.push({ source: "soundcloud", prefix: "scsearch" });
	return sources;
}

async function searchTrack(query, requestedBy) {
	let lastError = null;
	for (const { source, prefix } of searchSources()) {
		try {
			return await resolveWithYtDlp(`${prefix}1:${query}`, requestedBy, source);
		} catch (err) {
			lastError = err;
			log.debug(`Search via ${source} failed:`, errorText(err));
		}
	}
	throw musicError("not_found", friendlyExtractorError(lastError));
}

function candidateFrom(entry) {
	return {
		title: entry.title || "",
		uploader: entry.channel || entry.uploader || entry.artist || "",
		duration: Number.isFinite(entry.duration) ? entry.duration : null,
		url: entry.webpage_url || entry.url,
	};
}

/** Find a playable upload of a song known by title, artist, and length. */
async function matchSong(song, requestedBy, { sources = searchSources() } = {}) {
	const query = searchQuery(song);
	for (const { source, prefix } of sources) {
		let entries;
		try {
			entries = (await ytdlp.lookup(`${prefix}8:${query}`, { flat: true }))?.entries || [];
		} catch (err) {
			log.debug(`Match search via ${source} failed:`, errorText(err));
			continue;
		}
		const ranked = rankCandidates(song, entries.filter(Boolean).map(candidateFrom).filter((c) => c.url));
		if (source === "soundcloud" && !song.duration) {
			// SoundCloud previews show up as 30-second results, so try those last.
			const short = (c) => (c.duration && Math.abs(c.duration - 30) < 1 ? 1 : 0);
			ranked.sort((a, b) => short(a) - short(b));
		}
		for (const candidate of ranked.slice(0, 3)) {
			try {
				// SoundCloud sometimes swaps in a 30-second preview for the full song.
				const track = await resolveWithYtDlp(candidate.url, requestedBy, source, { allowPreview: false });
				if (song.duration && track.duration && track.duration < song.duration * 0.6) continue;
				return { ...track, title: displayTitle(song).slice(0, 200) };
			} catch (err) {
				log.debug(`Match via ${source} failed:`, errorText(err));
				if (source === "youtube" && isYoutubeBlock(err)) break;
			}
		}
	}
	throw musicError("not_found", `I couldn't find a playable version of **${displayTitle(song)}**.`);
}

/** A queued song whose audio source is looked up when its turn comes. */
function pendingTrack(song, requestedBy) {
	return {
		title: displayTitle(song).slice(0, 200),
		webpageUrl: song.url,
		streamUrl: null,
		duration: song.duration,
		source: "spotify",
		requestedBy: requestedBy || null,
		direct: false,
		pending: song,
	};
}

const UNAVAILABLE_TITLE = /^\[?(?:deleted|private|unavailable) video\]?$/i;
const BLOCKED_AVAILABILITY = new Set(["private", "premium_only", "subscriber_only", "needs_auth"]);

/** True when a flat playlist entry cannot be played. */
function isUnavailablePlaylistEntry(entry) {
	if (!entry) return true;
	const title = String(entry.title || "").trim();
	if (!title || UNAVAILABLE_TITLE.test(title)) return true;
	if (entry.availability && BLOCKED_AVAILABILITY.has(entry.availability)) return true;
	const id = entry.id || links.youtubeId(entry.webpage_url || entry.url || "");
	return !id || !/^[A-Za-z0-9_-]{11}$/.test(id);
}

/** A playlist video looked up when its turn comes, same as a Spotify song. */
function pendingYoutubeTrack(entry, requestedBy) {
	if (isUnavailablePlaylistEntry(entry)) return null;
	const id = entry.id || links.youtubeId(entry.webpage_url || entry.url || "");
	const url = `https://www.youtube.com/watch?v=${id}`;
	const title = String(entry.title || id).slice(0, 200);
	return {
		title,
		webpageUrl: url,
		streamUrl: null,
		duration: Number.isFinite(entry.duration) ? Math.round(entry.duration) : null,
		source: "youtube",
		requestedBy: requestedBy || null,
		direct: false,
		thumbnail: null,
		pending: {
			kind: "youtube",
			url,
			title,
			uploader: entry.channel || entry.uploader || "",
			duration: Number.isFinite(entry.duration) ? entry.duration : null,
		},
	};
}

async function resolveYoutubePending(pending, requestedBy) {
	const url = pending.url;
	if (Date.now() < youtubeBlockedUntil) {
		return youtubeFallback(url, requestedBy, new Error("[youtube] Sign in to confirm you're not a bot"));
	}
	try {
		return await resolveWithYtDlp(url, requestedBy, "youtube");
	} catch (err) {
		if (canFallBack(err)) return youtubeFallback(url, requestedBy, err);
		throw musicError("extractor", friendlyExtractorError(err) || "I couldn't load that YouTube video.");
	}
}

async function resolvePending(track) {
	if (!track.pending) return track;
	if (track.pending.kind === "youtube") return resolveYoutubePending(track.pending, track.requestedBy);
	return matchSong(track.pending, track.requestedBy);
}

/**
 * Expand a YouTube playlist with a flat listing, skip unavailable videos,
 * and resolve only the opening playable video so a long list cannot hang play.
 */
async function resolveYoutubePlaylist(request, requestedBy) {
	let listed;
	try {
		listed = await ytdlp.listPlaylist(request.url);
	} catch (err) {
		if (isYoutubeBlock(err)) youtubeBlockedUntil = Date.now() + YOUTUBE_COOLDOWN_MS;
		throw musicError(
			"extractor",
			friendlyExtractorError(err) || "I couldn't load that YouTube playlist. Try again, or play a single video.",
		);
	}

	const available = [];
	let unavailable = 0;
	for (const entry of listed.entries || []) {
		const track = pendingYoutubeTrack(entry, requestedBy);
		if (!track) {
			unavailable++;
			continue;
		}
		available.push(track);
	}
	if (!available.length) {
		throw musicError("not_found", "That playlist has no available videos.");
	}

	// Resolve the opening video now so a dead playlist fails right away.
	let lastError = null;
	for (let i = 0; i < Math.min(3, available.length); i++) {
		try {
			const first = await resolvePending(available[i]);
			return {
				tracks: [first, ...available.slice(i + 1)],
				collection: {
					source: "youtube",
					kind: "playlist",
					name: listed.name || "YouTube playlist",
					total: available.length,
					unavailable,
					listed: listed.count || available.length + unavailable,
				},
			};
		} catch (err) {
			lastError = err;
		}
	}
	throw lastError || musicError("not_found", "That playlist has no available videos.");
}

async function resolveSpotify(url, requestedBy) {
	const { kind, name, songs } = await fetchSpotify(url);
	if (kind === "track") return { tracks: [await matchSong(songs[0], requestedBy)] };

	const list = songs.slice(0, MAX_QUEUE);
	// Match the opening song now so a dead playlist fails right away.
	let lastError = null;
	for (let i = 0; i < Math.min(3, list.length); i++) {
		try {
			const first = await matchSong(list[i], requestedBy);
			const rest = list.slice(i + 1).map((song) => pendingTrack(song, requestedBy));
			return { tracks: [first, ...rest], collection: { kind, name, total: songs.length } };
		} catch (err) {
			lastError = err;
		}
	}
	throw lastError;
}

function isInternalAddress(address) {
	// Some VPNs and proxies map public sites into 198.18.0.0/15, so allow that range.
	if (/^198\.1[89]\./.test(address)) return false;
	return isPrivateAddress(address);
}

async function assertPublicUrl(url) {
	const parsed = new URL(url);
	if (parsed.username || parsed.password) throw musicError("unsupported", `I can't play that link. ${SUPPORTED_HINT}`);
	const host = parsed.hostname.replace(/^\[|\]$/g, "");
	const blocked = () => musicError("unsupported", "I can only play links to public websites.");
	if (isBlockedHostname(host)) throw blocked();
	let records;
	try {
		records = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
	} catch {
		throw musicError("not_found", "I couldn't reach that link. Check that it's spelled correctly.");
	}
	if (records.some((record) => isInternalAddress(record.address))) throw blocked();
}

/** Fetch a user-supplied URL, re-checking every redirect hop. */
async function fetchPublic(url, { headers, signal } = {}) {
	let current = url;
	for (let hop = 0; hop < 5; hop++) {
		await assertPublicUrl(current);
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
		let response;
		try {
			const abort = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal;
			response = await fetch(current, { redirect: "manual", signal: abort, headers });
		} finally {
			clearTimeout(timer);
		}
		const location = response.headers.get("location");
		if (response.status >= 300 && response.status < 400 && location) {
			response.body?.cancel().catch(() => {});
			current = new URL(location, current).href;
			if (!isHttpUrl(current)) break;
			continue;
		}
		return response;
	}
	throw musicError("playback_failed", "That link redirects too many times.");
}

async function resolveDirectUrl(url, requestedBy) {
	let response;
	try {
		response = await fetchPublic(url);
	} catch (err) {
		if (err.code && err.detail) throw err;
		throw musicError("playback_failed", "I couldn't download audio from that link.");
	}
	response.body?.cancel().catch(() => {});
	if (!response.ok) {
		throw musicError("not_found", `That link returned an error (${response.status}). It may have expired.`);
	}
	const type = response.headers.get("content-type") || "";
	if (/^text\/html/i.test(type)) throw musicError("unsupported", `I can't play that link. ${SUPPORTED_HINT}`);

	let title = url;
	try {
		title = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() || url);
	} catch {
		/* keep the raw url as the title */
	}
	return {
		title: String(title).slice(0, 200),
		webpageUrl: url,
		streamUrl: url,
		duration: null,
		source: "direct",
		requestedBy: requestedBy || null,
		direct: true,
	};
}

/** When YouTube refuses this host, look for the same song on SoundCloud. */
async function youtubeFallback(url, requestedBy, cause) {
	let meta = null;
	try {
		const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, {
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
		if (response.ok) meta = await response.json();
	} catch {
		/* fall through to the original error */
	}
	if (meta?.title) {
		const author = String(meta.author_name || "").replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim();
		const split = meta.title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
		const song = split
			? { title: split[2], artists: [split[1]], duration: null }
			: { title: meta.title, artists: [author], duration: null };
		try {
			return await matchSong(song, requestedBy, { sources: [{ source: "soundcloud", prefix: "scsearch" }] });
		} catch {
			/* report the YouTube failure below */
		}
	}
	throw musicError(
		"extractor",
		friendlyExtractorError(cause) || "I couldn't load that YouTube video. Try again, or search by song name.",
	);
}

async function resolveUrl(url, requestedBy) {
	const drm = links.drmService(url);
	if (drm) throw musicError("unsupported", `${drm} links aren't supported. ${SUPPORTED_HINT}`);

	if (isYoutubeUrl(url)) {
		const target = links.canonicalYoutubeUrl(url);
		if (links.youtubeId(url) && Date.now() < youtubeBlockedUntil) {
			return youtubeFallback(target, requestedBy, new Error("[youtube] Sign in to confirm you're not a bot"));
		}
		try {
			return await resolveWithYtDlp(target, requestedBy, "youtube");
		} catch (err) {
			if (links.youtubeId(url) && canFallBack(err)) return youtubeFallback(target, requestedBy, err);
			throw musicError("extractor", friendlyExtractorError(err) || "I couldn't load that YouTube link.");
		}
	}

	if (isSoundcloudUrl(url)) {
		try {
			return await resolveWithYtDlp(url, requestedBy, "soundcloud");
		} catch (err) {
			throw musicError("extractor", friendlyExtractorError(err) || "I couldn't load that SoundCloud link.");
		}
	}

	await assertPublicUrl(url);
	if (looksLikeDirectMedia(url)) return resolveDirectUrl(url, requestedBy);

	try {
		return await resolveWithYtDlp(url, requestedBy, "url");
	} catch (err) {
		const detail = friendlyExtractorError(err);
		throw musicError("unsupported", detail || `I can't play that link. ${SUPPORTED_HINT}`);
	}
}

/**
 * Turn a search query or URL into one or more playable tracks.
 * Spotify links are matched to a playable upload by title and artist.
 */
async function resolveQuery(query, requestedBy) {
	const input = String(query || "").trim();
	if (!input) throw musicError("empty");

	const link = links.parseLink(input);
	if (!link) return { tracks: [await searchTrack(input, requestedBy)] };
	if (link.unsupported) throw musicError("unsupported", `I can't open that kind of link. ${SUPPORTED_HINT}`);
	if (isSpotifyUrl(link.url)) return resolveSpotify(link.url, requestedBy);
	const playlist = links.youtubePlaylistRequest(input);
	if (playlist) return resolveYoutubePlaylist(playlist, requestedBy);
	return { tracks: [await resolveUrl(link.url, requestedBy)] };
}

async function resolveTrack(query, requestedBy) {
	return (await resolveQuery(query, requestedBy)).tracks[0];
}

async function streamTrack(track) {
	if (track.direct) {
		// Fetch in Node and hand FFmpeg a pipe. Some FFmpeg builds (including
		// ffmpeg-static) fail to open HTTPS URLs even when they can decode audio.
		const response = await fetchPublic(track.streamUrl);
		if (!response.ok || !response.body) {
			response.body?.cancel().catch(() => {});
			throw musicError("playback_failed");
		}
		return { input: Readable.fromWeb(response.body), process: null };
	}

	const child = ytdlp.stream(track.webpageUrl);
	return { input: child.stdout, process: child };
}

module.exports = {
	isHttpUrl,
	looksLikeDirectMedia,
	isYoutubeUrl,
	resolveQuery,
	resolveTrack,
	resolvePending,
	isUnavailablePlaylistEntry,
	streamTrack,
	fetchPublic,
	trackInfo,
	friendlyExtractorError,
	isYoutubeBlock,
};
