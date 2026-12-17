"use strict";
/**
 * Pure link helpers for the x-link spore fix. No discord.js in here, so the
 * regex can be unit-tested with a tiny script (see test/links.test.js).
 */

/**
 * Matches a *plain* x.com / twitter.com status link.
 *
 *  - host must come right after "http(s)://", so fxtwitter.com, vxtwitter.com,
 *    fixupx.com and "fixupx.com/x.com/..." never match (already fixed).
 *  - (?<!<) skips links wrapped in <...>; that is how people suppress embeds
 *    on purpose, so we respect it.
 *  - the optional tail eats /photo/1 or /video/1 and the ?s=20 tracking junk.
 *
 * Groups: 1 = user, 2 = status id.
 */
const X_STATUS_RE =
	/(?<!<)https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d+)(?:\/(?:photo|video)\/\d+)?(?:\?[^\s<>|]*)?/gi;

/** Only allow sane hostnames in the configurable replacement host. */
function safeHost(host) {
	return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host || "") ? host : "fixupx.com";
}

/** Does this text contain at least one plain x/twitter status link? */
function hasPlainXLink(text) {
	X_STATUS_RE.lastIndex = 0;
	const found = X_STATUS_RE.test(text || "");
	X_STATUS_RE.lastIndex = 0;
	return found;
}

/**
 * Rewrite every plain status link to https://<host>/<user>/status/<id>.
 * Everything else (spoiler pipes, other words, markdown) is left untouched,
 * so ||https://x.com/a/status/1|| stays a spoiler.
 *
 * @returns {{ text: string, count: number }}
 */
function rewriteXLinks(text, host = "fixupx.com") {
	const h = safeHost(host);
	let count = 0;
	const out = String(text || "").replace(X_STATUS_RE, (_m, user, id) => {
		count++;
		return `https://${h}/${user}/status/${id}`;
	});
	return { text: out, count };
}

module.exports = { X_STATUS_RE, hasPlainXLink, rewriteXLinks, safeHost };
