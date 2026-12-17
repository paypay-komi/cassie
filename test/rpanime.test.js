const test = require("node:test");
const assert = require("node:assert/strict");

const { ACTIONS, seasonOpen, planAction } = require("../lib/rpanime/actions");
const { planBumps, renderTally, noteAction } = require("../lib/rpanime/counts");
const { parseBrowse, randomMedia, listMedia } = require("../lib/rpanime/browse");
const {
	addToShelf,
	removeFromShelf,
	setStatus,
	setScore,
	canonicalStatus,
	renderShelf,
} = require("../lib/rpanime/shelf");
const { planVote, applyVote, rankBoard, renderRank, saveVote } = require("../lib/rpanime/crush");
const { fromJikan, searchCharacters, windowFor } = require("../lib/rpanime/characters");
const { resolveImage, imageKey, CATEGORIES } = require("../lib/rpanime/images");
const { safeImageUrl, monthKey, isSketchy } = require("../lib/rpanime/text");
const { parseCustomId, hopButtons, rankId, listId } = require("../lib/rpanime/buttons");
const { present } = require("../lib/rpanime/present");
const { komiCarrot, withCarrot } = require("../lib/rpanime/carrot");
const { runBop } = require("../lib/rpanime/run");

function jsonResponse(body, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	};
}

const HOPS = [
	"bye", "heal", "smack", "splash", "spray",
	"banghead", "fly", "like", "play", "pout", "sing", "smug", "think", "vomit", "wag",
	"baka", "bored", "confused", "disgust", "drunk", "fail", "nope", "psycho", "teehee", "thinking", "wasted",
	"tsundere", "deredere", "yandere",
	"throw", "trick",
];

test("roleplay hops are the burrow book, and the suggestive one stays out", () => {
	assert.deepEqual(Object.keys(ACTIONS).sort(), [...HOPS].sort());
	assert.equal(ACTIONS.lewd, undefined);
	const heal = planAction({ name: "heal", authorLabel: "Bun", targetLabel: "Pal" });
	assert.match(heal.text, /carrot/);
	assert.match(heal.text, /Pal/);
	const solo = planAction({ name: "pout", authorLabel: "Bun" });
	assert.match(solo.text, /pouts/);
	const missing = planAction({ name: "heal", authorLabel: "Bun" });
	assert.equal(missing.ok, false);
	assert.equal(missing.kind, "target");
	const blocked = planAction({ name: "smack", authorLabel: "Bun", targetLabel: "Pal", blocked: true });
	assert.equal(blocked.kind, "blocked");
	assert.match(blocked.text, /unblock/);
	const guess = planAction({ name: "smak", authorLabel: "Bun", targetLabel: "Pal" });
	assert.match(guess.text, /smack/);
});

test("snowballs and treats follow the utc season", () => {
	assert.equal(seasonOpen("christmas", new Date("2026-12-14T12:00:00Z")), true);
	assert.equal(seasonOpen("christmas", new Date("2026-01-06T23:00:00Z")), true);
	assert.equal(seasonOpen("christmas", new Date("2026-01-07T00:00:00Z")), false);
	assert.equal(seasonOpen("halloween", new Date("2026-10-31T00:00:00Z")), true);
	assert.equal(seasonOpen("halloween", new Date("2026-11-01T00:00:00Z")), false);
	const snow = planAction({
		name: "throw",
		authorLabel: "Bun",
		targetLabel: "Pal",
		now: new Date("2026-12-14T00:00:00Z"),
	});
	assert.match(snow.text, /snowball/);
	const closed = planAction({
		name: "trick",
		authorLabel: "Bun",
		now: new Date("2026-12-14T00:00:00Z"),
	});
	assert.equal(closed.kind, "season");
	assert.match(closed.text, /October/);
});

test("the tally counts hugs received and kisses given, not a self-hug", async () => {
	assert.deepEqual(planBumps("hug", "a", "a"), []);
	assert.deepEqual(planBumps("hug", "a", "b"), [{ userId: "b", action: "hug", field: "received" }]);
	assert.deepEqual(planBumps("kiss", "a", "b"), [{ userId: "a", action: "kiss", field: "given" }]);
	assert.deepEqual(planBumps("smack", "a", "b"), [{ userId: "b", action: "smack", field: "received" }]);
	const rows = [];
	const prisma = {
		rpanimeActionCount: {
			async upsert({ where, create, update }) {
				const key = where.guildId_userId_action;
				const idx = rows.findIndex((row) => row.userId === key.userId && row.action === key.action);
				if (idx === -1) {
					rows.push({ ...create });
					return rows[rows.length - 1];
				}
				const field = Object.keys(update)[0];
				rows[idx][field] += update[field].increment;
				return rows[idx];
			},
		},
	};
	await noteAction(prisma, { guildId: "g", actorId: "a", targetId: "b", action: "hug" });
	await noteAction(prisma, { guildId: "g", actorId: "a", targetId: "b", action: "hug" });
	await noteAction(prisma, { guildId: "g", actorId: "a", targetId: "b", action: "kiss" });
	assert.equal(rows.find((row) => row.action === "hug").received, 2);
	assert.equal(rows.find((row) => row.action === "kiss").given, 1);
	const text = renderTally(rows, "Pal");
	assert.match(text, /Hugs received:\*\* 2/);
	assert.match(text, /Kisses given:\*\* 1/);
	assert.match(text, /Smacks received:\*\* 0/);
});

test("the shelf pins, scores, and refuses a full or muddy title", () => {
	assert.equal(canonicalStatus("MANGA", "watching"), "reading");
	assert.equal(canonicalStatus("ANIME", "reading"), "watching");
	let entries = [];
	const added = addToShelf(entries, { kind: "anime", title: "Bunny Days" });
	assert.equal(added.ok, true);
	entries = [{ ...added.entry, id: "1" }];
	assert.equal(addToShelf(entries, { kind: "anime", title: "bunny   days" }).error, "exists");
	const scored = setScore(entries, { title: "Bunny Days", score: "8" });
	assert.equal(scored.entry.score, 8);
	assert.equal(setScore(entries, { title: "Bunny Days", score: "11" }).error, "score");
	assert.equal(setScore(entries, { title: "Bunny Days", score: "0" }).error, "score");
	const status = setStatus(entries, { title: "Bunny Days", status: "reading" });
	assert.equal(status.entry.status, "watching");
	const manga = addToShelf(entries, { kind: "manga", title: "Bunny Days" });
	entries.push({ ...manga.entry, id: "2" });
	assert.equal(removeFromShelf(entries, { title: "Bunny Days" }).error, "ambiguous");
	const gone = removeFromShelf(entries, { title: "Bunny Days", kind: "MANGA" });
	assert.equal(gone.entry.id, "2");
	const packed = Array.from({ length: 100 }, (_, i) => ({ kind: "ANIME", titleKey: `t${i}`, title: `T${i}` }));
	assert.equal(addToShelf(packed, { kind: "manga", title: "One more" }).error, "full");
	const view = renderShelf([{ kind: "ANIME", title: "Bunny Days", titleKey: "bunny days", status: "planned", score: 8 }]);
	assert.match(view.text, /on the pile/);
	assert.match(view.text, /8\/10/);
});

test("monthly votes replace themselves and the board sorts by hops", async () => {
	const now = new Date("2026-12-14T00:00:00Z");
	assert.equal(monthKey(now), "2026-12");
	const first = planVote({ guildId: "g", userId: "u", kind: "waifu", name: "Rem", now });
	assert.equal(first.ok, true);
	const next = planVote({ guildId: "g", userId: "u", kind: "waifu", name: "Shinobu", now });
	const votes = applyVote(applyVote([], first.row), next.row);
	assert.equal(votes.length, 1);
	assert.equal(votes[0].name, "Shinobu");
	assert.equal(planVote({ guildId: "", userId: "u", kind: "waifu", name: "Rem" }).error, "guild");
	assert.equal(planVote({ guildId: "g", userId: "u", kind: "waifu", name: "explicit sex bunny" }).error, "sketchy");
	const board = rankBoard([
		{ guildId: "g", kind: "waifu", monthKey: "2026-12", name: "Rem", nameKey: "rem" },
		{ guildId: "g", kind: "waifu", monthKey: "2026-12", name: "Rem", nameKey: "rem" },
		{ guildId: "g", kind: "waifu", monthKey: "2026-12", name: "Anya", nameKey: "anya" },
		{ guildId: "g", kind: "husbando", monthKey: "2026-12", name: "Ignored", nameKey: "ignored" },
	], { guildId: "g", kind: "waifu", month: "2026-12" });
	assert.equal(board.rows[0].name, "Rem");
	assert.equal(board.rows[0].count, 2);
	assert.match(renderRank(board, { kind: "waifu", month: "2026-12" }), /leaderboard/);
	const saved = [];
	const prisma = {
		rpanimeCrushVote: {
			async upsert({ where, create, update }) {
				const key = where.guildId_userId_monthKey_kind;
				const idx = saved.findIndex((row) => row.userId === key.userId && row.kind === key.kind && row.monthKey === key.monthKey);
				if (idx === -1) {
					saved.push({ ...create });
					return saved[saved.length - 1];
				}
				saved[idx] = { ...saved[idx], ...update };
				return saved[idx];
			},
		},
	};
	await saveVote(prisma, first.row);
	await saveVote(prisma, next.row);
	assert.equal(saved.length, 1);
	assert.equal(saved[0].name, "Shinobu");
});

test("browse stays on safe titles and can use the backup shelf", async () => {
	assert.equal(parseBrowse(["screenshot", "anime"]).error, "mode");
	assert.equal(parseBrowse(["random"]).error, "kind");
	let calls = 0;
	const random = await randomMedia("ANIME", async () => {
		calls += 1;
		if (calls === 1) {
			return jsonResponse({ data: { title: "nope", rating: "Rx - Hentai" } });
		}
		return jsonResponse({
			data: {
				title: "Bunny Days",
				rating: "PG-13",
				synopsis: "Soft hops.",
				url: "https://example.test/bunny",
				images: { jpg: { image_url: "https://cdn.myanimelist.net/images/bunny.jpg" } },
			},
		});
	});
	assert.equal(random.ok, true);
	assert.match(random.text, /Bunny Days/);
	assert.equal(calls, 2);
	const popular = await listMedia("popular", "MANGA", async (url) => {
		if (String(url).includes("jikan")) return jsonResponse({}, 503);
		return jsonResponse({
			data: {
				Page: {
					media: [{
						title: { english: "Carrot Pages" },
						description: "A short manga.",
						chapters: 3,
						format: "MANGA",
						status: "FINISHED",
						siteUrl: "https://example.test/pages",
						isAdult: false,
					}],
				},
			},
		});
	});
	assert.equal(popular.ok, true);
	assert.match(popular.text, /Carrot Pages/);
});

test("character cards drop sketchy blurbs and picture types stay on safe hosts", async () => {
	assert.equal(fromJikan({ name: "Rem", about: "A kind maid.", images: { jpg: { image_url: "https://cdn.myanimelist.net/images/rem.jpg" } }, url: "https://myanimelist.net/character/1" }).name, "Rem");
	assert.equal(fromJikan({ name: "Nope", about: "This is hentai." }), null);
	assert.equal(isSketchy("a quiet bun"), false);
	assert.equal(safeImageUrl("http://i.waifu.pics/a.png"), null);
	assert.equal(safeImageUrl("https://evil.test/a.png"), null);
	assert.match(safeImageUrl("https://i.waifu.pics/a.gif"), /waifu\.pics/);
	assert.equal(imageKey("za warudo"), "zawarudo");
	assert.equal(windowFor(3).jikanPage, 2);
	const textHop = await resolveImage("fbi", async () => {
		throw new Error("should not fetch");
	});
	assert.match(textHop.text, /serverstash patrol/);
	assert.equal(textHop.imageUrl, null);
	const neko = await resolveImage("neko", async () => jsonResponse({ url: "https://i.waifu.pics/neko.gif" }));
	assert.equal(neko.imageUrl, "https://i.waifu.pics/neko.gif");
	const rem = await resolveImage("rem", async () => jsonResponse({
		data: [{
			name: "Rem",
			about: "On the shelf.",
			url: "https://myanimelist.net/character/1",
			images: { jpg: { image_url: "https://cdn.myanimelist.net/images/rem.jpg" } },
		}],
	}));
	assert.match(rem.text, /Rem/);
	assert.match(rem.imageUrl, /myanimelist\.net/);
	const found = await searchCharacters("Re", async () => jsonResponse({ data: [] }));
	assert.equal(found.error, "none");
	assert.equal(CATEGORIES.lewd, undefined);
	assert.ok(CATEGORIES.zawarudo);
});

test("buttons stay on the rpanime prefix and a bad id is refused", () => {
	assert.deepEqual(parseCustomId("rpanime:rank:waifu:2"), { type: "rank", board: "waifu", page: 2 });
	assert.equal(parseCustomId("rpanime:rank:waifu:99").page, 20);
	assert.equal(parseCustomId("shop:buy"), null);
	assert.equal(parseCustomId("rpanime:list:12345678901234567:1").userId, "12345678901234567");
	const buttons = hopButtons((page) => rankId("husbando", page), 1, true, true);
	assert.ok(buttons.every((button) => button.id.startsWith("rpanime:")));
	const payload = present("Hello burrow", { buttons, imageUrl: "https://evil.test/x.png" });
	assert.equal(payload.components.length, 2);
	assert.equal(JSON.stringify(payload).includes("evil.test"), false);
	assert.throws(() => present("hi", { buttons: [{ id: "nope", label: "Hop" }] }));
	assert.match(listId("12345678901234567", 0), /^rpanime:list:/);
});

test("the spare carrot is rare, thanks Komi, and does not ping or grant anything", () => {
	const shown = komiCarrot(() => 0);
	assert.match(shown, /Komi/);
	assert.match(shown, /Cassie/);
	assert.equal(shown.includes("@"), false);
	assert.equal(shown.includes("everyone"), false);
	assert.equal(komiCarrot(() => 0.5), "");
	assert.equal(withCarrot("snowball", () => 0.9), "snowball");
	assert.match(withCarrot("snowball", () => 0), /snowball/);
	assert.match(withCarrot("snowball", () => 0), /for Komi/);
});

test("a closed seasonal hop does not grow a carrot", async () => {
	const replies = [];
	const message = {
		author: { id: "1", toString() { return "<@1>"; } },
		mentions: { users: { first() { return null; } } },
		guild: { id: "g" },
		guildId: "g",
		client: {},
		reply: async (payload) => {
			replies.push(payload);
			return payload;
		},
		channel: { send: async () => { throw new Error("should not send"); } },
	};
	await runBop(message, ["trick"], { now: new Date("2026-12-14T00:00:00Z"), random: () => 0 });
	const packed = JSON.stringify(replies[0]);
	assert.match(packed, /October/);
	assert.equal(packed.includes("Komi"), false);
});

test("rpanime commands stay off slash and the new files load", () => {
	for (const name of ["roleplay", "animeshelf", "myshelf", "waifu", "husbando", "animepic"]) {
		const command = require(`../commands/text/${name}.js`);
		assert.equal(command.name, name);
		assert.equal(command.slash, false);
		assert.equal(command.category.name, "Anime");
		assert.ok(command.commandId);
	}
	for (const file of ["text", "actions", "http", "counts", "buttons", "shelf", "browse", "crush", "characters", "images", "present", "run", "carrot"]) {
		require(`../lib/rpanime/${file}`);
	}
	const event = require("../events/rpanimeButtons");
	assert.equal(typeof event.execute, "function");
	assert.equal(event.name, "interactionCreate");
});
