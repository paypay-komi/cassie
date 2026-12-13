const test = require("node:test");
const assert = require("node:assert/strict");
const anime = require("../lib/anime");

function jsonResponse(body, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	};
}

test("anime cards drop adult ratings and keep a short safe summary", () => {
	assert.equal(anime.isSfwJikan({ rating: "Rx - Hentai", title: "nope" }), false);
	const card = anime.cardFromJikan({
		title: "Bunny Days",
		type: "TV",
		episodes: 12,
		score: 8.2,
		synopsis: "<br>A quiet show.",
		url: "https://example.test/bunny",
		rating: "PG-13",
	}, "anime");
	assert.match(anime.renderCard(card), /Bunny Days/);
	assert.match(anime.renderCard(card), /A quiet show/);
	assert.equal(anime.renderCard(card).includes("<br>"), false);
});

test("lookup uses AniList when Jikan fails", async () => {
	const result = await anime.lookup("bunny", "ANIME", {
		fetchImpl: async (url) => {
			if (String(url).includes("jikan")) return jsonResponse({}, 503);
			return jsonResponse({
				data: {
					Page: {
						media: [{
							title: { english: "Bunny Days" },
							description: "Warm and short.",
							episodes: 4,
							averageScore: 80,
							status: "FINISHED",
							format: "TV",
							siteUrl: "https://example.test/bunny",
							isAdult: false,
						}],
					},
				},
			});
		},
	});
	assert.equal(result.ok, true);
	assert.match(result.text, /Bunny Days/);
});

test("lookup says the service is down when both sources fail", async () => {
	const result = await anime.lookup("bunny", "ANIME", {
		fetchImpl: async () => jsonResponse({}, 500),
	});
	assert.deepEqual(result, { ok: false, error: "down" });
});
