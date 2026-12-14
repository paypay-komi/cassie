const anime = require("../anime");
const { fetchJson } = require("./http");
const { isSketchy, safeImageUrl } = require("./text");

const JIKAN = "https://api.jikan.moe/v4";
const SHOW = 10;
const JIKAN_PAGE_SIZE = 25;

function fromJikan(item) {
	if (!item?.name) return null;
	const about = anime.plain(item.about || "").slice(0, 220);
	if (isSketchy(`${item.name} ${about}`)) return null;
	const imageUrl = safeImageUrl(item.images?.jpg?.image_url || item.images?.jpg?.large_image_url || "");
	return {
		name: item.name,
		url: item.url || "",
		imageUrl: imageUrl || "",
		about,
	};
}

function windowFor(index) {
	const start = Math.max(0, index) * SHOW;
	return {
		jikanPage: Math.floor(start / JIKAN_PAGE_SIZE) + 1,
		offset: start % JIKAN_PAGE_SIZE,
	};
}

async function searchCharacters(query, fetchImpl) {
	const text = String(query || "").trim();
	if (text.length < 2) {
		return { ok: false, error: "query", text: "Give a name. Two characters at least. 🥕" };
	}
	if (isSketchy(text)) {
		return { ok: false, error: "sketchy", text: "That name isn't one I'll look up. 🐰" };
	}
	try {
		const body = await fetchJson(`${JIKAN}/characters?q=${encodeURIComponent(text)}&limit=8&order_by=favorites&sort=desc`, { fetchImpl });
		const characters = (body?.data || []).map(fromJikan).filter(Boolean).slice(0, 3);
		if (!characters.length) {
			return { ok: false, error: "none", text: "No safe match on the character shelf. Try a clearer name. 🐰" };
		}
		return { ok: true, characters };
	} catch {
		return { ok: false, error: "down", text: "The character shelf didn't answer. Try again in a minute. 🐰" };
	}
}

async function randomCharacter(fetchImpl) {
	for (let attempt = 0; attempt < 4; attempt += 1) {
		try {
			const body = await fetchJson(`${JIKAN}/random/characters`, { fetchImpl });
			const character = fromJikan(body?.data);
			if (character?.imageUrl) return { ok: true, character };
		} catch {
			return { ok: false, error: "down", text: "The character shelf didn't answer. Try again in a minute. 🐰" };
		}
	}
	return { ok: false, error: "none", text: "I couldn't find a safe random bun on the shelf. Try again. 🐰" };
}

async function topCharacters(index, fetchImpl) {
	const { jikanPage, offset } = windowFor(index);
	try {
		const body = await fetchJson(`${JIKAN}/top/characters?page=${jikanPage}`, { fetchImpl });
		const all = (body?.data || []).map(fromJikan).filter(Boolean);
		const characters = all.slice(offset, offset + SHOW);
		const moreOnPage = offset + SHOW < all.length;
		const hasNext = moreOnPage || Boolean(body?.pagination?.has_next_page);
		if (!characters.length) {
			return { ok: false, error: "none", text: "No safe picks on that page. 🐰", characters: [], hasNext: false };
		}
		return { ok: true, characters, hasNext, hasPrev: index > 0 };
	} catch {
		return { ok: false, error: "down", text: "The character shelf didn't answer. Try again in a minute. 🐰", characters: [], hasNext: false };
	}
}

function renderCharacterList(kind, characters, { page = 0, heading } = {}) {
	const noun = kind === "husbando" ? "husbando" : "waifu";
	const title = heading || (noun === "husbando" ? "Husbando shelf" : "Waifu shelf");
	const lines = characters.map((character, i) => {
		const about = character.about ? `\n${character.about}` : "";
		return `**${page * SHOW + i + 1}.** ${character.name}${about}`;
	});
	const link = characters.find((character) => character.url)?.url;
	return [
		`## ${title}`,
		...lines,
		link || "",
		`-# Pick who you like. The monthly ${noun} board is this server's votes. 🥕`,
	].filter(Boolean).join("\n");
}

function renderOne(kind, character, label) {
	const noun = kind === "husbando" ? "husbando" : "waifu";
	return [
		`## ${label}`,
		`**${character.name}**`,
		character.about || "",
		character.url || "",
		`-# Pin them with \`c.rp${noun} vote ${character.name}\`. 🐰`,
	].filter(Boolean).join("\n");
}

module.exports = {
	SHOW,
	fromJikan,
	windowFor,
	searchCharacters,
	randomCharacter,
	topCharacters,
	renderCharacterList,
	renderOne,
};
