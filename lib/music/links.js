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

/** Remove the wrappers Discord users put around links. */
function unwrap(value) {
	let text = String(value || "").trim();
	// Markdown link: [label](https://...)
	const markdown = text.match(/^\[[^\]]*\]\(\s*<?(https?:\/\/[^\s>]+?)>?\s*\)$/i);
	if (markdown) return markdown[1];

	for (let i = 0; i < 3; i++) {
		const before = text;
		text = text
			.replace(/^\|\|([\s\S]*)\|\|$/, "$1")
			.replace(/^<([^<>]*)>$/, "$1")
			.replace(/^`([^`]*)`$/, "$1")
			.replace(/^"([^"]*)"$/, "$1")
			.replace(/^\(([^()]*)\)$/, "$1")
			.trim();
		if (text === before) break;
	}
	return text;
}

/**
 * Pull a link out of a play query.
 * Returns null for plain search text, { url } for a usable link, or
 * { unsupported } for a link Cassie won't open.
 */
function parseLink(query) {
	const whole = unwrap(query).replace(/\[[^\]]*\]\(\s*<?(https?:\/\/[^\s>]+?)>?\s*\)/gi, " $1 ").trim();
	const uri = whole.match(/^spotify:([a-z]+):([A-Za-z0-9]+)$/i);
	if (uri) return { url: `https://open.spotify.com/${uri[1].toLowerCase()}/${uri[2]}` };

	const tokens = whole.split(/\s+/).map(unwrap);
	for (const token of tokens) {
		if (/^[a-z][a-z0-9+.-]*:\/\//i.test(token)) {
			const cleaned = token.replace(/[>]+$/, "");
			if (!isHttpUrl(cleaned)) return { unsupported: cleaned };
			return { url: new URL(cleaned).href };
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
		if (SPOTIFY_KINDS.has(kind) && /^[A-Za-z0-9]{22}$/.test(id)) return { kind, id };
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

module.exports = {
	parseLink,
	parseSpotifyUrl,
	youtubeId,
	canonicalYoutubeUrl,
	isHttpUrl,
	isYoutubeUrl,
	isSoundcloudUrl,
	isSpotifyUrl,
	drmService,
};
