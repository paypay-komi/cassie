"use strict";

const { parseSpotifyUrl } = require("./links");

const TIMEOUT_MS = 10_000;

function spotifyError(code, detail) {
	const err = new Error(detail);
	err.code = code;
	err.detail = detail;
	return err;
}

function clean(text) {
	return String(text || "").replace(/\s+/g, " ").trim();
}

/** Read the track data embedded in Spotify's public embed page. */
function parseEmbedPage(html) {
	const match = String(html).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
	if (!match) return null;
	let entity;
	try {
		entity = JSON.parse(match[1])?.props?.pageProps?.state?.data?.entity;
	} catch {
		return null;
	}
	if (!entity) return null;

	const toSong = (title, artists, durationMs, id) => ({
		title: clean(title),
		artists: artists.map(clean).filter(Boolean),
		duration: Number.isFinite(durationMs) ? Math.round(durationMs / 1000) : null,
		url: `https://open.spotify.com/track/${id}`,
	});

	if (entity.type === "track") {
		const song = toSong(
			entity.title || entity.name,
			(entity.artists || []).map((artist) => artist.name),
			entity.duration,
			entity.id,
		);
		return { kind: "track", name: song.title, songs: song.title ? [song] : [] };
	}

	const songs = (entity.trackList || [])
		.filter((item) => item?.uri?.startsWith("spotify:track:") && item.title)
		.map((item) =>
			toSong(item.title, String(item.subtitle || "").split(","), item.duration, item.uri.split(":")[2]),
		);
	return { kind: entity.type, name: clean(entity.title || entity.name), songs };
}

/** Follow spotify.link short links to the open.spotify.com page they point at. */
async function expandShortLink(url, fetchImpl) {
	const response = await fetchImpl(url, { redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS) });
	const landed = response.url || url;
	if (parseSpotifyUrl(landed)) {
		response.body?.cancel?.().catch(() => {});
		return landed;
	}
	const body = await response.text();
	return body.match(/https:\/\/open\.spotify\.com\/(?:track|album|playlist|artist|episode|show)\/[A-Za-z0-9]{22}/)?.[0] || null;
}

async function fetchSpotify(url, fetchImpl = fetch) {
	let target = parseSpotifyUrl(url);
	try {
		if (!target && new URL(url).hostname !== "open.spotify.com") {
			const expanded = await expandShortLink(url, fetchImpl);
			target = expanded && parseSpotifyUrl(expanded);
		}
	} catch {
		target = null;
	}
	if (target?.invalid) {
		throw spotifyError("unsupported", `That Spotify ${target.kind} link looks incomplete. Copy it again and retry.`);
	}
	if (!target || target.unsupported) {
		throw spotifyError(
			"unsupported",
			"I can play Spotify track, album, and playlist links. Try one of those, or search by song name.",
		);
	}

	let page;
	try {
		const response = await fetchImpl(`https://open.spotify.com/embed/${target.kind}/${target.id}`, {
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		page = parseEmbedPage(await response.text());
	} catch {
		throw spotifyError("extractor", "I couldn't reach Spotify right now. Try again in a moment.");
	}
	if (!page) {
		throw spotifyError("not_found", `I couldn't find that Spotify ${target.kind}. It may be private or removed.`);
	}
	if (!page.songs.length) {
		throw spotifyError("not_found", `That Spotify ${target.kind} has no songs I can play.`);
	}
	return { ...page, kind: target.kind };
}

module.exports = { fetchSpotify, parseEmbedPage };
