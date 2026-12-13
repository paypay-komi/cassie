const JIKAN = "https://api.jikan.moe/v4";
const ANILIST = "https://graphql.anilist.co";
const TIMEOUT_MS = 8000;

function plain(value) {
	return String(value || "")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<[^>]+>/g, "")
		.replace(/&quot;/g, "\"")
		.replace(/&#039;/g, "'")
		.replace(/&amp;/g, "&")
		.replace(/\s+\n/g, "\n")
		.replace(/[ \t]{2,}/g, " ")
		.trim();
}

function isSfwJikan(item) {
	const rating = String(item?.rating || "");
	if (/rx/i.test(rating) || /hentai/i.test(rating)) return false;
	const genres = item?.genres || item?.themes || [];
	return !genres.some((genre) => /hentai/i.test(genre?.name || genre || ""));
}

function cardFromJikan(item, kind) {
	if (!item || !isSfwJikan(item)) return null;
	const title = item.title_english || item.title || item.name || "Untitled";
	const bits = [];
	if (item.type || item.episodes || item.chapters) {
		bits.push([item.type, item.episodes ? `${item.episodes} eps` : null, item.chapters ? `${item.chapters} ch` : null].filter(Boolean).join(" · "));
	}
	if (item.score) bits.push(`Score ${item.score}`);
	if (item.status) bits.push(item.status);
	const about = plain(item.synopsis || item.about).slice(0, 400);
	const url = item.url || (item.mal_id ? `https://myanimelist.net/${kind}/${item.mal_id}` : "");
	return { title, bits, about, url };
}

function cardFromAniList(media) {
	if (!media || media.isAdult) return null;
	const title = media.title?.english || media.title?.romaji || "Untitled";
	const bits = [media.format, media.episodes ? `${media.episodes} eps` : null, media.chapters ? `${media.chapters} ch` : null, media.averageScore ? `Score ${media.averageScore}` : null, media.status].filter(Boolean);
	return {
		title,
		bits,
		about: plain(media.description).slice(0, 400),
		url: media.siteUrl || "",
	};
}

function renderCard(card) {
	if (!card) return null;
	const lines = [`## ${card.title}`];
	if (card.bits?.length) lines.push(card.bits.join(" · "));
	if (card.about) lines.push(card.about);
	if (card.url) lines.push(card.url);
	return lines.join("\n");
}

async function fetchJson(url, { fetchImpl, method = "GET", body, timeoutMs = TIMEOUT_MS } = {}) {
	const fetchFn = fetchImpl || global.fetch;
	const res = await fetchFn(url, {
		method,
		body,
		signal: AbortSignal.timeout(timeoutMs),
		headers: {
			Accept: "application/json",
			"Content-Type": "application/json",
			"User-Agent": "CassieDiscordBot",
		},
	});
	if (!res.ok) {
		const error = new Error(`HTTP ${res.status}`);
		error.status = res.status;
		throw error;
	}
	return res.json();
}

async function searchJikan(query, type, fetchImpl) {
	const url = `${JIKAN}/${type === "MANGA" ? "manga" : "anime"}?q=${encodeURIComponent(query)}&limit=5&sfw=true`;
	const body = await fetchJson(url, { fetchImpl });
	const item = (body.data || []).find(isSfwJikan);
	return cardFromJikan(item, type === "MANGA" ? "manga" : "anime");
}

async function searchAniList(query, type, fetchImpl) {
	const queryText = `query ($search: String, $type: MediaType) { Page(perPage: 5) { media(search: $search, type: $type, isAdult: false) { id title { romaji english } description episodes chapters averageScore status format siteUrl isAdult } } }`;
	const body = await fetchJson(ANILIST, {
		fetchImpl,
		method: "POST",
		body: JSON.stringify({ query: queryText, variables: { search: query, type } }),
	});
	const media = body?.data?.Page?.media?.find((entry) => entry && !entry.isAdult);
	return cardFromAniList(media);
}

async function lookup(query, type, options = {}) {
	const text = String(query || "").trim();
	if (text.length < 2) return { ok: false, error: "query" };
	try {
		const card = await searchJikan(text, type, options.fetchImpl);
		if (card) return { ok: true, text: renderCard(card) };
	} catch {
		/* try the other public source */
	}
	try {
		const card = await searchAniList(text, type, options.fetchImpl);
		if (card) return { ok: true, text: renderCard(card) };
	} catch {
		return { ok: false, error: "down" };
	}
	return { ok: false, error: "none" };
}

async function seasonNow(options = {}) {
	try {
		const body = await fetchJson(`${JIKAN}/seasons/now?sfw=true&limit=8`, { fetchImpl: options.fetchImpl });
		const lines = (body.data || []).filter(isSfwJikan).slice(0, 5).map((item) => {
			const title = item.title_english || item.title;
			return `• **${title}**${item.score ? ` (${item.score})` : ""}`;
		});
		if (!lines.length) return { ok: false, error: "none" };
		return { ok: true, text: ["## Airing now", ...lines].join("\n") };
	} catch {
		return { ok: false, error: "down" };
	}
}

async function character(query, options = {}) {
	const text = String(query || "").trim();
	if (text.length < 2) return { ok: false, error: "query" };
	try {
		const body = await fetchJson(`${JIKAN}/characters?q=${encodeURIComponent(text)}&limit=5`, { fetchImpl: options.fetchImpl });
		const item = (body.data || [])[0];
		if (!item) return { ok: false, error: "none" };
		const about = plain(item.about).slice(0, 400);
		const lines = [`## ${item.name}`, about, item.url].filter(Boolean);
		return { ok: true, text: lines.join("\n") };
	} catch {
		return { ok: false, error: "down" };
	}
}

module.exports = {
	plain,
	isSfwJikan,
	cardFromJikan,
	cardFromAniList,
	renderCard,
	lookup,
	seasonNow,
	character,
};
