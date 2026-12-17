const anime = require("../anime");
const { fetchJson } = require("./http");

const JIKAN = "https://api.jikan.moe/v4";
const ANILIST = "https://graphql.anilist.co";

function mediaPath(kind) {
	return kind === "MANGA" ? "manga" : "anime";
}

function heading(mode, kind) {
	const noun = mediaPath(kind);
	if (mode === "random") return `A random ${noun} hop`;
	if (mode === "trending") return `Trending ${noun} in the serverstash`;
	return `Popular ${noun} in the serverstash`;
}

function renderLines(title, lines) {
	return [`## ${title}`, ...lines, "-# SFW shelf only. 🐰"].join("\n");
}

function jikanLines(items, kind) {
	return (items || [])
		.map((item) => {
			const card = anime.cardFromJikan(item, mediaPath(kind));
			if (!card) return null;
			const score = item.score ? ` · score ${item.score}` : "";
			return `• **${card.title}**${score}`;
		})
		.filter(Boolean)
		.slice(0, 5);
}

function anilistLines(media) {
	return (media || [])
		.map((entry) => {
			const card = anime.cardFromAniList(entry);
			if (!card) return null;
			return `• **${card.title}**`;
		})
		.filter(Boolean)
		.slice(0, 5);
}

async function randomMedia(kind, fetchImpl) {
	const path = mediaPath(kind);
	for (let attempt = 0; attempt < 4; attempt += 1) {
		try {
			const body = await fetchJson(`${JIKAN}/random/${path}`, { fetchImpl });
			const card = anime.cardFromJikan(body?.data, path);
			if (!card) continue;
			const image = body?.data?.images?.jpg?.large_image_url || body?.data?.images?.jpg?.image_url || null;
			return {
				ok: true,
				text: [`## ${heading("random", kind)}`, anime.renderCard(card), "-# Fresh off the shelf. 🥕"].join("\n"),
				imageUrl: image,
			};
		} catch {
			return { ok: false, error: "down", text: "The shelf didn't answer. Try again in a minute. 🐰" };
		}
	}
	return {
		ok: false,
		error: "none",
		text: "I only found grown-up titles, so I left them on the high shelf. Try again. 🐰",
	};
}

async function listFromAniList(mode, kind, fetchImpl) {
	const sort = mode === "trending" ? "TRENDING_DESC" : "POPULARITY_DESC";
	const query = "query ($type: MediaType, $sort: [MediaSort]) { Page(perPage: 5) { media(type: $type, sort: $sort, isAdult: false) { id title { romaji english } description episodes chapters averageScore status format siteUrl isAdult } } }";
	const body = await fetchJson(ANILIST, {
		fetchImpl,
		method: "POST",
		body: JSON.stringify({ query, variables: { type: kind, sort: [sort] } }),
	});
	const lines = anilistLines(body?.data?.Page?.media);
	if (!lines.length) return { ok: false, error: "none", text: "Nothing safe on that shelf right now. 🐰" };
	return { ok: true, text: renderLines(heading(mode, kind), lines), imageUrl: null };
}

async function listMedia(mode, kind, fetchImpl) {
	const path = mediaPath(kind);
	const filter = mode === "trending" ? (kind === "MANGA" ? "&filter=publishing" : "&filter=airing") : "";
	try {
		const body = await fetchJson(`${JIKAN}/top/${path}?sfw=true&limit=8${filter}`, { fetchImpl });
		const lines = jikanLines(body?.data, kind);
		if (lines.length) {
			const first = (body.data || []).find((item) => anime.isSfwJikan(item));
			const image = first?.images?.jpg?.large_image_url || first?.images?.jpg?.image_url || null;
			return { ok: true, text: renderLines(heading(mode, kind), lines), imageUrl: image };
		}
	} catch {
		/* AniList is the backup Cassie already uses for lookups. */
	}
	try {
		return await listFromAniList(mode, kind, fetchImpl);
	} catch {
		return { ok: false, error: "down", text: "The shelf didn't answer. Try again in a minute. 🐰" };
	}
}

function parseBrowse(args) {
	const mode = String(args?.[0] || "").toLowerCase();
	const kindWord = String(args?.[1] || "").toLowerCase();
	if (!mode) return { ok: false, error: "help" };
	if (!["random", "popular", "trending"].includes(mode)) {
		return {
			ok: false,
			error: "mode",
			text: "Say random, popular, or trending. Example: `c.animeshelf trending anime`. 🐰",
		};
	}
	if (!["anime", "manga"].includes(kindWord)) {
		return {
			ok: false,
			error: "kind",
			text: "Say anime or manga after that. Example: `c.animeshelf popular manga`. 🥕",
		};
	}
	return { ok: true, mode, kind: kindWord === "manga" ? "MANGA" : "ANIME" };
}

function browseHelp() {
	return [
		"## Warren shelf",
		"`c.animeshelf random anime` or `random manga`",
		"`c.animeshelf popular anime` or `popular manga`",
		"`c.animeshelf trending anime` or `trending manga`",
		"-# Trending means airing anime and publishing manga. SFW only. 🐰",
	].join("\n");
}

async function runBrowseQuery(args, fetchImpl) {
	const parsed = parseBrowse(args);
	if (!parsed.ok && parsed.error === "help") return { ok: true, text: browseHelp(), imageUrl: null };
	if (!parsed.ok) return parsed;
	if (parsed.mode === "random") return randomMedia(parsed.kind, fetchImpl);
	return listMedia(parsed.mode, parsed.kind, fetchImpl);
}

module.exports = {
	parseBrowse,
	browseHelp,
	randomMedia,
	listMedia,
	runBrowseQuery,
	jikanLines,
};
