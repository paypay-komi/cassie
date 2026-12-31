"use strict";

// Hosts people often paste without https:// in front.
const BARE_HOST =
	/^(?:www\.|m\.|music\.|on\.|open\.)?(?:youtube\.com|youtu\.be|soundcloud\.com|spotify\.com|spotify\.link)\//i;

// Services whose audio is DRM-protected and that Cassie can't read track lists from.
const DRM_HOSTS = [
	[/(^|\.)music\.apple\.com$/, "Apple Music"],
	[/(^|\.)deezer\.com$|(^|\.)deezer\.page\.link$|(^|\.)link\.deezer\.com$/, "Deezer"],
	[/(^|\.)tidal\.com$/, "Tidal"],
	[/(^|\.)music\.amazon\.[a-z.]+$/, "Amazon Music"],
	[/(^|\.)pandora\.com$/, "Pandora"],
];

const SPOTIFY_KINDS = new Set(["track", "album", "playlist"]);

function hostIs(host, domain) {
	return host === domain || host.endsWith(`.${domain}`);
}

function hostname(url) {
	return new URL(url).hostname.toLowerCase().replace(/\.$/, "");
}

function isHttpUrl(value) {
	try {
		const parsed = new URL(value);
		return parsed.protocol === "http:" || parsed.protocol === "https:";
	} catch {
		return false;
	}
}

function isYoutubeUrl(url) {
	try {
		const host = hostname(url);
		return hostIs(host, "youtube.com") || hostIs(host, "youtu.be") || hostIs(host, "youtube-nocookie.com");
	} catch {
		return false;
	}
}

function isSoundcloudUrl(url) {
	try {
		return hostIs(hostname(url), "soundcloud.com");
	} catch {
		return false;
	}
}

function isSpotifyUrl(url) {
	try {
		const host = hostname(url);
		return (
			hostIs(host, "spotify.com") ||
			hostIs(host, "spotify.link") ||
			hostIs(host, "spotify.app.link") ||
			hostIs(host, "spoti.fi")
		);
	} catch {
		return false;
	}
}

function drmService(url) {
	const host = hostname(url);
	return DRM_HOSTS.find(([pattern]) => pattern.test(host))?.[1] || null;
}

// Characters Discord users wrap links in: <>, ||, backticks, quotes, bold, italics.
const LEADING_WRAPPER = /^[<>|`"'“”‘’*_~([{]+/;
const TRAILING_WRAPPER = /[<>|`"'“”‘’*.,;:!?\]}]+$/;

/** Remove the formatting and punctuation around a single link token. */
function cleanToken(token) {
	const lead = token.match(LEADING_WRAPPER)?.[0] || "";
	let text = token.slice(lead.length);
	// `_` and `~` can end a real URL, so drop them only when they opened the wrapper.
	const paired = ["_", "~"].filter((char) => lead.includes(char)).join("");
	const trailing = paired ? new RegExp(`[${paired}]+$`) : null;
	for (;;) {
		const before = text;
		text = text.replace(TRAILING_WRAPPER, "");
		if (trailing) text = text.replace(trailing, "");
		// Keep a closing parenthesis that belongs to the URL itself.
		if (text.endsWith(")") && text.split(")").length > text.split("(").length) text = text.slice(0, -1);
		if (text === before) return text;
	}
}

/**
 * Pull a link out of a play query.
 * Returns null for plain search text, { url } for a usable link, or
 * { unsupported } for a link Cassie won't open.
 */
function parseLink(query) {
	// Markdown link: [label](https://...)
	const whole = String(query || "").replace(/\[[^\]]*\]\(\s*<?(https?:\/\/[^\s>]+?)>?\s*\)/gi, " $1 ").trim();
	const tokens = whole.split(/\s+/).map(cleanToken);
	const uri = tokens.length === 1 && tokens[0].match(/^spotify:([a-z]+):([A-Za-z0-9]+)$/i);
	if (uri) return { url: `https://open.spotify.com/${uri[1].toLowerCase()}/${uri[2]}` };

	for (const token of tokens) {
		if (/^[a-z][a-z0-9+.-]*:\/\//i.test(token)) {
			if (!isHttpUrl(token)) return { unsupported: token };
			return { url: new URL(token).href };
		}
		if (BARE_HOST.test(token)) {
			const candidate = `https://${token}`;
			if (isHttpUrl(candidate)) return { url: new URL(candidate).href };
		}
	}
	return null;
}

/** Parse open.spotify.com links, including /intl-xx/, /embed/ and /user/x/ forms. */
function parseSpotifyUrl(url) {
	const parsed = new URL(url);
	const parts = parsed.pathname.split("/").filter(Boolean);
	for (let i = 0; i < parts.length - 1; i++) {
		const kind = parts[i].toLowerCase();
		const id = parts[i + 1];
		if (SPOTIFY_KINDS.has(kind)) {
			return /^[A-Za-z0-9]{22}$/.test(id) ? { kind, id } : { kind, id, invalid: true };
		}
		if (["artist", "episode", "show"].includes(kind)) return { kind, id, unsupported: true };
	}
	return null;
}

function youtubeId(url) {
	if (!isYoutubeUrl(url)) return null;
	const parsed = new URL(url);
	const host = parsed.hostname.toLowerCase();
	const parts = parsed.pathname.split("/").filter(Boolean);
	let id = null;
	if (hostIs(host, "youtu.be")) id = parts[0];
	else if (parsed.searchParams.get("v")) id = parsed.searchParams.get("v");
	else if (["shorts", "live", "embed", "v"].includes(parts[0])) id = parts[1];
	return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** Drop share-tracking and mix/playlist parameters from a single-video link. */
function canonicalYoutubeUrl(url) {
	const id = youtubeId(url);
	return id ? `https://www.youtube.com/watch?v=${id}` : url;
}

/** YouTube playlist ids are letters, digits, underscore, and hyphen. */
function youtubePlaylistId(url) {
	if (!isYoutubeUrl(url)) return null;
	try {
		const id = new URL(url).searchParams.get("list");
		return id && /^[A-Za-z0-9_-]{2,}$/.test(id) ? id : null;
	} catch {
		return null;
	}
}

function canonicalYoutubePlaylistUrl(listId) {
	return `https://www.youtube.com/playlist?list=${listId}`;
}

/** True when the query asks for the playlist, ignoring the URL itself. */
function asksForYoutubePlaylist(query) {
	const text = String(query || "")
		.replace(/\[[^\]]*\]\(\s*<?https?:\/\/[^\s>]+>?\s*\)/gi, " ")
		.replace(/https?:\/\/\S+/gi, " ")
		.replace(/\b(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\/\S+/gi, " ");
	return /(?:^|\s)playlist(?:\s|$)/i.test(text);
}

/**
 * Decide whether a play query should expand a YouTube playlist.
 * A watch link that also has a list plays that one video, unless the
 * user writes the word "playlist" beside the link.
 * A playlist URL with no video id always expands.
 */
function youtubePlaylistRequest(query) {
	const link = parseLink(query);
	if (!link?.url || !isYoutubeUrl(link.url)) return null;
	const listId = youtubePlaylistId(link.url);
	if (!listId) return null;
	const videoId = youtubeId(link.url);
	if (videoId && !asksForYoutubePlaylist(query)) return null;
	return {
		listId,
		url: canonicalYoutubePlaylistUrl(listId),
		videoId: videoId || null,
	};
}

module.exports = {
	parseLink,
	parseSpotifyUrl,
	youtubeId,
	youtubePlaylistId,
	youtubePlaylistRequest,
	canonicalYoutubeUrl,
	canonicalYoutubePlaylistUrl,
	isHttpUrl,
	isYoutubeUrl,
	isSoundcloudUrl,
	isSpotifyUrl,
	drmService,
};
