"use strict";
/**
 * Pure link helpers for sporelink. No discord.js in here, so the rewrite
 * rules can be unit-tested with node --test.
 *
 * Links inside Discord spoilers (||...||) or <angle brackets> are ignored.
 * Already-fixed hosts never match, because each rule only allows the
 * original site's hostname.
 */

/** Replace closed spoiler regions with spaces so indices stay stable. */
function maskSpoilers(text) {
	return String(text || "").replace(/\|\|[\s\S]*?\|\|/g, (m) => " ".repeat(m.length));
}

/**
 * Each rule:
 *  - re: global regex, (?<!<) so "<url>" embed-suppressions are skipped.
 *  - key: dedupe identity (platform + id).
 *  - fix: embed-friendly URL.
 */
const RULES = [
	{
		name: "x",
		// host must sit right after the scheme, so fxtwitter.com / fixupx.com never match.
		re: /(?<!<)https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:([A-Za-z0-9_]{1,15})\/)?(?:i\/web\/)?status(?:es)?\/(\d+)(?:\/(?:photo|video)\/\d+)?(?:\?[^\s<>|]*)?/gi,
		key: (_m, _user, id) => `x:${id}`,
		fix: (_m, user, id) => {
			const u = user && user.toLowerCase() !== "i" ? user : "i";
			return `https://fixupx.com/${u}/status/${id}`;
		},
	},
	{
		name: "instagram-post",
		re: /(?<!<)https?:\/\/(?:www\.)?(?:instagram\.com|instagr\.am)\/(p|reel|reels|tv)\/([A-Za-z0-9._-]+)(?:\/[^\s<>|]*)?/gi,
		key: (_m, _kind, id) => `ig:${id}`,
		fix: (_m, kind, id) => {
			const pathKind = kind.toLowerCase() === "reels" ? "reel" : kind.toLowerCase();
			return `https://ddinstagram.com/${pathKind}/${id}`;
		},
	},
	{
		name: "instagram-stories",
		re: /(?<!<)https?:\/\/(?:www\.)?instagram\.com\/stories\/([A-Za-z0-9._]+)\/(\d+)(?:\/)?(?:\?[^\s<>|]*)?/gi,
		key: (_m, _user, id) => `ig:stories:${id}`,
		fix: (_m, user, id) => `https://ddinstagram.com/stories/${user}/${id}`,
	},
	{
		name: "instagram-share",
		re: /(?<!<)https?:\/\/(?:www\.)?instagram\.com\/share\/(?:(reel|p|reels)\/)?([A-Za-z0-9._-]+)(?:\/)?(?:\?[^\s<>|]*)?/gi,
		key: (_m, _kind, id) => `ig:share:${id}`,
		fix: (_m, kind, id) => {
			const k = !kind || kind.toLowerCase() === "reels" ? "reel" : kind.toLowerCase();
			return `https://ddinstagram.com/share/${k}/${id}`;
		},
	},
	{
		name: "tiktok-video",
		re: /(?<!<)https?:\/\/(?:www\.|m\.)?tiktok\.com\/(@[A-Za-z0-9._]+)\/(video|photo)\/(\d+)(?:\/)?(?:\?[^\s<>|]*)?/gi,
		key: (_m, _user, _kind, id) => `tt:${id}`,
		fix: (_m, user, kind, id) => `https://vxtiktok.com/${user}/${kind}/${id}`,
	},
	{
		name: "tiktok-short",
		re: /(?<!<)https?:\/\/(?:(vm|vt)\.tiktok\.com\/([A-Za-z0-9]+)\/?|(?:www\.)?tiktok\.com\/t\/([A-Za-z0-9]+)\/?)(?:\?[^\s<>|]*)?/gi,
		key: (_m, _host, vmId, tId) => `ttshort:${(vmId || tId).toLowerCase()}`,
		fix: (_m, host, vmId, tId) => {
			if (tId) return `https://vxtiktok.com/t/${tId}`;
			return `https://${host}.vxtiktok.com/${vmId}`;
		},
	},
	{
		name: "reddit",
		re: /(?<!<)https?:\/\/(?:(?:www|old|new|sh|np)\.)?reddit\.com\/(r\/[A-Za-z0-9_]+\/(?:comments|s)\/[A-Za-z0-9_]+(?:\/[A-Za-z0-9_%-]+)?|comments\/[A-Za-z0-9_]+(?:\/[A-Za-z0-9_%-]+)?|gallery\/[A-Za-z0-9_]+)\/?(?:\?[^\s<>|]*)?/gi,
		key: (_m, path) => {
			const found = path.match(/\/(?:comments|gallery|s)\/([A-Za-z0-9_]+)/i)
				|| path.match(/^comments\/([A-Za-z0-9_]+)/i)
				|| path.match(/^gallery\/([A-Za-z0-9_]+)/i);
			return `rd:${(found ? found[1] : path).toLowerCase()}`;
		},
		fix: (_m, path) => `https://rxddit.com/${path.replace(/\/+$/, "")}`,
	},
	{
		name: "reddit-short",
		re: /(?<!<)https?:\/\/(?:www\.)?redd\.it\/([A-Za-z0-9]+)\/?(?:\?[^\s<>|]*)?/gi,
		key: (_m, id) => `rd:${id.toLowerCase()}`,
		fix: (_m, id) => `https://rxddit.com/${id}`,
	},
	{
		name: "bsky",
		re: /(?<!<)https?:\/\/(?:www\.)?bsky\.app\/profile\/([A-Za-z0-9._:-]+)\/post\/([A-Za-z0-9]+)(?:\?[^\s<>|]*)?/gi,
		key: (_m, handle, id) => `bsky:${handle.toLowerCase()}:${id}`,
		fix: (_m, handle, id) => `https://fxbsky.app/profile/${handle}/post/${id}`,
	},
	{
		name: "pixiv",
		re: /(?<!<)https?:\/\/(?:www\.)?pixiv\.net\/(?:(?:[a-z]{2}\/)?artworks\/(\d+)|member_illust\.php\?(?:[^\s<>|]*&)?illust_id=(\d+)(?:&[^\s<>|]*)?)(?:\?[^\s<>|]*)?/gi,
		key: (_m, artId, illustId) => `px:${artId || illustId}`,
		fix: (_m, artId, illustId) => `https://phixiv.net/artworks/${artId || illustId}`,
	},
];

/**
 * Collect unique embed-friendly URLs from a message.
 * @returns {string[]}
 */
function extractFixedLinks(text) {
	const masked = maskSpoilers(text);
	const seen = new Set();
	const out = [];
	for (const rule of RULES) {
		const re = new RegExp(rule.re.source, rule.re.flags);
		for (const match of masked.matchAll(re)) {
			const key = rule.key(...match);
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(rule.fix(...match));
		}
	}
	return out;
}

function hasFixableLink(text) {
	return extractFixedLinks(text).length > 0;
}

module.exports = {
	RULES,
	maskSpoilers,
	extractFixedLinks,
	hasFixableLink,
};
