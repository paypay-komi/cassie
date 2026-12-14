/** Shared string helpers for the bunny anime and roleplay commands. */

function normalizeTitle(value) {
	return String(value || "").replace(/\s+/g, " ").trim();
}

function titleKey(value) {
	return normalizeTitle(value).toLowerCase();
}

/** UTC month bucket for the waifu / husbando burrow board. */
function monthKey(date) {
	const when = date instanceof Date ? date : new Date(date);
	const month = String(when.getUTCMonth() + 1).padStart(2, "0");
	return `${when.getUTCFullYear()}-${month}`;
}

const IMAGE_ROOTS = ["waifu.pics", "nekos.best", "myanimelist.net", "anilist.co"];

/**
 * Keep picture hops on https hosts we actually asked for.
 * A bad payload must not become an embed.
 */
function safeImageUrl(value) {
	let url;
	try {
		url = new URL(String(value || ""));
	} catch {
		return null;
	}
	if (url.protocol !== "https:") return null;
	const host = url.hostname.toLowerCase();
	const allowed = IMAGE_ROOTS.some((root) => host === root || host.endsWith(`.${root}`));
	if (!allowed) return null;
	return url.toString();
}

/** Obvious adult wording. Used on character blurbs and vote names. */
function isSketchy(value) {
	return /hentai|ecchi|\bnude\b|\bnsfw\b|explicit sex/i.test(String(value || ""));
}

module.exports = {
	normalizeTitle,
	titleKey,
	monthKey,
	safeImageUrl,
	isSketchy,
};
