const { fetchJson } = require("./http");
const { safeImageUrl, isSketchy } = require("./text");
const { searchCharacters } = require("./characters");

/**
 * Picture hops.
 * waifu.pics and nekos.best are free, keyless, SFW endpoints.
 * Named characters fall back to Jikan, which Cassie already uses.
 * A few meme hops have no safe picture catalog, so they ship as burrow lines.
 */
const CATEGORIES = {
	neko: { source: "waifu", endpoint: "neko", caption: "A neko hops through the burrow. 🐰" },
	nekogif: { source: "waifu", endpoint: "neko", preferGif: true, caption: "A neko gif, ears bouncing. 🐰" },
	kemo: { source: "nekos", endpoint: "kitsune", caption: "A kemonomimi friend with fluffy ears. 🥕" },
	waifu: { source: "waifu", endpoint: "waifu", caption: "A waifu pick from the catalog." },
	nekotina: { source: "waifu", endpoint: "neko", caption: "Nekotina left a pawprint in the burrow. 🥕" },
	rem: { source: "jikan", query: "Rem", caption: "Rem, from the character shelf." },
	shinobu: { source: "waifu", endpoint: "shinobu", jikan: "Oshino Shinobu", caption: "Shinobu, doughnut optional. 🐰" },
	poi: { source: "jikan", query: "Yuudachi", caption: "Poi! A cheerful hop." },
	awoo: { source: "waifu", endpoint: "awoo", caption: "Awoo. The burrow howls softly." },
	fbi: { source: "text", caption: "The serverstash patrol hops in. You are not in trouble. Probably. 🐰" },
	jpose: { source: "text", caption: "One paw forward, a dramatic burrow pose. The hop holds." },
	nani: { source: "text", caption: "Nani?! Both ears shoot straight up. 🐰" },
	rero: { source: "text", caption: "A tiny tongue blep. Rero. 🐰" },
	zawarudo: { source: "text", caption: "ZA WARUDO. The burrow freezes mid-hop... then time hops again. 🥕" },
};

function imageKey(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z]/g, "");
}

function imageHelp() {
	const names = Object.keys(CATEGORIES).join(", ");
	return [
		"## Picture hops",
		`\`c.animepic <hop>\``,
		names,
		"-# A few meme hops are burrow lines. The picture catalogs don't have a safe gif for them. 🐰",
	].join("\n");
}

async function waifuPic(endpoint, { preferGif = false, fetchImpl } = {}) {
	let last = null;
	const tries = preferGif ? 3 : 1;
	for (let i = 0; i < tries; i += 1) {
		const body = await fetchJson(`https://api.waifu.pics/sfw/${encodeURIComponent(endpoint)}`, { fetchImpl });
		const url = safeImageUrl(body?.url);
		if (!url) continue;
		last = url;
		if (!preferGif || url.includes(".gif")) return url;
	}
	return last;
}

async function nekosPic(endpoint, fetchImpl) {
	const body = await fetchJson(`https://nekos.best/api/v2/${encodeURIComponent(endpoint)}`, { fetchImpl });
	return safeImageUrl(body?.results?.[0]?.url);
}

async function resolveImage(raw, fetchImpl) {
	const key = imageKey(raw);
	if (!key) return { ok: true, kind: "help", text: imageHelp(), imageUrl: null };
	const spec = CATEGORIES[key];
	if (!spec) {
		return {
			ok: false,
			error: "unknown",
			text: "I don't have that picture type. Try `c.animepic` for the list. 🐰",
		};
	}
	if (spec.source === "text") {
		return { ok: true, kind: "text", text: spec.caption, imageUrl: null };
	}
	try {
		let imageUrl = null;
		if (spec.source === "waifu") imageUrl = await waifuPic(spec.endpoint, { preferGif: spec.preferGif, fetchImpl });
		if (spec.source === "nekos") imageUrl = await nekosPic(spec.endpoint, fetchImpl);
		if (spec.source === "jikan" || (!imageUrl && spec.jikan)) {
			const found = await searchCharacters(spec.query || spec.jikan, fetchImpl);
			const character = found.characters?.find((entry) => entry.imageUrl && !isSketchy(entry.name));
			if (character) {
				return {
					ok: true,
					kind: "image",
					text: `**${character.name}**\n${spec.caption}`,
					imageUrl: character.imageUrl,
				};
			}
			if (!imageUrl) {
				return found.ok === false
					? { ok: false, error: found.error, text: found.text }
					: { ok: false, error: "none", text: "No safe picture for that hop right now. 🐰" };
			}
		}
		if (!imageUrl) {
			return { ok: false, error: "none", text: "No safe picture for that hop right now. 🐰" };
		}
		return { ok: true, kind: "image", text: spec.caption, imageUrl };
	} catch {
		return { ok: false, error: "down", text: "The picture serverstash didn't answer. Try again in a minute. 🐰" };
	}
}

module.exports = {
	CATEGORIES,
	imageKey,
	imageHelp,
	resolveImage,
};
