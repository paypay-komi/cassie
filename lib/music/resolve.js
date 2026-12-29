"use strict";

const { URL } = require("url");
const { Readable } = require("stream");
const youtubedl = require("youtube-dl-exec");
const { getLogger } = require("../logger");

const log = getLogger("MusicResolve");

const DIRECT_EXT = /\.(mp3|ogg|oga|opus|wav|flac|m4a|aac|webm|mp4)(\?|$)/i;
const YOUTUBE_HOST = /(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)youtube-nocookie\.com$/i;

function isHttpUrl(value) {
	try {
		const parsed = new URL(value);
		return parsed.protocol === "http:" || parsed.protocol === "https:";
	} catch {
		return false;
	}
}

function looksLikeDirectMedia(url) {
	try {
		const parsed = new URL(url);
		return DIRECT_EXT.test(parsed.pathname);
	} catch {
		return false;
	}
}

function isYoutubeUrl(url) {
	try {
		return YOUTUBE_HOST.test(new URL(url).hostname);
	} catch {
		return false;
	}
}

function friendlyExtractorError(err) {
	const text = String(err?.stderr || err?.message || err || "");
	if (/sign in to confirm|not a bot|confirm you.re not a bot/i.test(text)) {
		return "YouTube blocked this host. Try a SoundCloud link, a direct audio URL, or a search that SoundCloud can find.";
	}
	if (/ffmpeg|ffprobe/i.test(text) && /not found|ENOENT/i.test(text)) {
		return "Playback needs FFmpeg on this host.";
	}
	if (/video unavailable|private video|removed/i.test(text)) {
		return "That track is unavailable.";
	}
	return null;
}

async function dumpInfo(query) {
	return youtubedl(query, {
		dumpSingleJson: true,
		noWarnings: true,
		skipDownload: true,
		noCheckCertificates: true,
		noPlaylist: true,
		preferFreeFormats: true,
	});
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
		streamUrl: info.url && isHttpUrl(info.url) ? info.url : webpageUrl,
		duration: Number.isFinite(info.duration) ? Math.round(info.duration) : null,
		source: source || info.extractor_key || info.extractor || "unknown",
		requestedBy: requestedBy || null,
		direct: false,
	};
}

async function resolveDirectUrl(url, requestedBy) {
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

async function resolveWithYtDlp(query, requestedBy, source) {
	const info = firstEntry(await dumpInfo(query));
	const track = trackFromInfo(info, requestedBy, source);
	if (!track) {
		const err = new Error("not_found");
		err.code = "not_found";
		throw err;
	}
	return track;
}

/**
 * Turn a search query or URL into a playable track.
 * Direct audio URLs skip yt-dlp. Searches try YouTube, then SoundCloud.
 */
async function resolveTrack(query, requestedBy) {
	const input = String(query || "").trim();
	if (!input) {
		const err = new Error("empty");
		err.code = "empty";
		throw err;
	}

	if (isHttpUrl(input)) {
		if (looksLikeDirectMedia(input) && !isYoutubeUrl(input)) {
			return resolveDirectUrl(input, requestedBy);
		}
		try {
			return await resolveWithYtDlp(input, requestedBy, isYoutubeUrl(input) ? "youtube" : "url");
		} catch (err) {
			if (looksLikeDirectMedia(input)) {
				return resolveDirectUrl(input, requestedBy);
			}
			const friendly = friendlyExtractorError(err);
			const wrapped = new Error(friendly || "playback_failed");
			wrapped.code = friendly ? "extractor" : "not_found";
			wrapped.detail = friendly;
			throw wrapped;
		}
	}

	const attempts = [
		{ query: `ytsearch1:${input}`, source: "youtube" },
		{ query: `scsearch1:${input}`, source: "soundcloud" },
	];

	let lastError = null;
	for (const attempt of attempts) {
		try {
			return await resolveWithYtDlp(attempt.query, requestedBy, attempt.source);
		} catch (err) {
			lastError = err;
			log.debug(`Search via ${attempt.source} failed:`, err.message || err);
		}
	}

	const friendly = friendlyExtractorError(lastError);
	const wrapped = new Error(friendly || "not_found");
	wrapped.code = "not_found";
	wrapped.detail = friendly;
	throw wrapped;
}

async function streamTrack(track) {
	if (track.direct) {
		// Fetch in Node and hand FFmpeg a pipe. Some FFmpeg builds (including
		// ffmpeg-static) fail to open HTTPS URLs even when they can decode audio.
		const response = await fetch(track.streamUrl, { redirect: "follow" });
		if (!response.ok || !response.body) {
			const err = new Error("playback_failed");
			err.code = "playback_failed";
			throw err;
		}
		return { input: Readable.fromWeb(response.body), process: null };
	}

	const child = youtubedl.exec(
		track.webpageUrl,
		{
			output: "-",
			format: "bestaudio/best",
			quiet: true,
			noWarnings: true,
			noCheckCertificates: true,
			noPlaylist: true,
		},
		{ stdio: ["ignore", "pipe", "pipe"] },
	);

	// Skip/stop kills this process on purpose. Swallow the expected exit so a
	// killed yt-dlp cannot crash the shard.
	if (typeof child.catch === "function") child.catch(() => {});
	child.stdout?.on("error", () => {});
	child.stderr?.on("error", () => {});
	child.on?.("error", () => {});

	return { input: child.stdout, process: child };
}

module.exports = {
	isHttpUrl,
	looksLikeDirectMedia,
	isYoutubeUrl,
	resolveTrack,
	streamTrack,
	friendlyExtractorError,
};
