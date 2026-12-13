const test = require("node:test");
const assert = require("node:assert/strict");

const rankCard = require("../lib/rankCard");
const shop = require("../lib/shop");
const profile = require("../lib/profile");
const giveaways = require("../lib/giveaways");
const polls = require("../lib/polls");
const suggestions = require("../lib/suggestions");
const fun = require("../lib/localFun");
const hangman = require("../lib/hangman");
const trivia = require("../lib/trivia");
const rounds = require("../lib/triviaRounds");
const buttonRoles = require("../lib/buttonRoles");
const counters = require("../lib/counters");
const autoreply = require("../lib/autoreply");
const companion = require("../lib/companion");
const slowmode = require("../lib/slowmode");

test("rank card escapes names and renders a png", async () => {
	const svg = rankCard.buildSvg({
		username: "<Bunny & Co>",
		level: 3,
		rank: 2,
		current: 40,
		needed: 100,
		total: 400,
		accent: 0xf2a7c3,
	});
	assert.equal(svg.includes("<Bunny"), false);
	assert.match(svg, /&lt;Bunny &amp; Co&gt;/);
	assert.equal(rankCard.parseAccent("#f2a"), 0xff22aa);
	assert.equal(rankCard.parseAccent("nope"), null);
	const png = await rankCard.renderPng({
		username: "Cassie",
		level: 1,
		rank: 1,
		current: 10,
		needed: 100,
		total: 10,
	});
	assert.ok(png.length > 500);
	assert.equal(png[0], 0x89);
});

test("shop purchase and sale plans respect stock, limits, and funds", () => {
	const item = { enabled: true, price: 20, sellPrice: 8, stock: 2, maxOwn: 3 };
	assert.equal(shop.planPurchase({ item, balance: 100, owned: 0, quantity: 2 }).cost, 40);
	assert.equal(shop.planPurchase({ item, balance: 10, owned: 0, quantity: 1 }).error, "broke");
	assert.equal(shop.planPurchase({ item, balance: 100, owned: 0, quantity: 3 }).error, "stock");
	assert.equal(shop.planPurchase({ item, balance: 100, owned: 2, quantity: 2 }).error, "limit");
	assert.equal(shop.planSale({ item, owned: 2, quantity: 2 }).payout, 16);
	assert.equal(shop.planSale({ item: { sellPrice: null }, owned: 2, quantity: 1 }).error, "unsellable");
	const parsed = shop.parseShopAdd(["100", "warm", "cookie", "--sell", "0", "--stock", "4"]);
	assert.equal(parsed.name, "warm cookie");
	assert.equal(parsed.sellPrice, null);
	assert.equal(parsed.stock, 4);
	assert.deepEqual(shop.parseItemArgs(["2", "warm", "cookie"]), {
		name: "warm cookie",
		nameKey: "warm cookie",
		quantity: 2,
	});
});

test("reputation cooldown and profile text", () => {
	const now = Date.parse("2026-12-13T00:00:00Z");
	assert.equal(profile.repReady(null, now).ok, true);
	const recent = profile.repReady(new Date(now - 60_000), now);
	assert.equal(recent.ok, false);
	assert.equal(profile.cleanBio("  hello   @everyone  "), "hello @\u200beveryone");
	const text = profile.renderProfile({ username: "Ada", bio: "", reputation: 2 });
	assert.match(text, /Ada/);
	assert.match(text, /Reputation:\*\* 2/);
});

test("giveaways parse and pick distinct winners", () => {
	const parsed = giveaways.parseGiveawayStart(["1h", "2", "cookie", "party", "--role", "<@&123456789012345678>"]);
	assert.equal(parsed.winners, 2);
	assert.equal(parsed.prize, "cookie party");
	assert.equal(parsed.roleId, "123456789012345678");
	const winners = giveaways.pickWinners(["a", "b", "a", "c"], 2, () => 0);
	assert.equal(winners.length, 2);
	assert.equal(new Set(winners).size, 2);
	assert.equal(giveaways.parseGiveawayStart(["2s", "1", "x"]).error, "time");
});

test("polls replace single votes and tally them", () => {
	const parsed = polls.parsePoll(["10m", "Cats", "or", "dogs?", "|", "cats", "|", "dogs", "--multi"]);
	assert.equal(parsed.multi, true);
	assert.equal(parsed.options.length, 2);
	const votes = [];
	const once = polls.applyVote(votes, { userId: "u", optionId: "a", multi: false });
	const swapped = polls.applyVote(once, { userId: "u", optionId: "b", multi: false });
	assert.deepEqual(swapped, [{ userId: "u", optionId: "b" }]);
	const cleared = polls.applyVote(swapped, { userId: "u", optionId: "b", multi: false });
	assert.deepEqual(cleared, []);
	const tallied = polls.tally([{ id: "b", label: "dogs" }], swapped);
	assert.equal(tallied[0].votes, 1);
});

test("suggestion votes toggle and posts have a minimum length", () => {
	assert.equal(suggestions.nextVote(1, 1), null);
	assert.equal(suggestions.nextVote(1, -1), -1);
	assert.equal(suggestions.cleanPost("too short"), null);
	assert.equal(suggestions.counts([{ value: 1 }, { value: 1 }, { value: -1 }]).up, 2);
});

test("local fun picks, ships, and stays inside its lists", () => {
	assert.equal(fun.choose(["tea", "cake"], () => 0), "tea");
	assert.equal(fun.parseChoices("tea, cake").length, 2);
	assert.equal(fun.shipScore("Ada", "Bea"), fun.shipScore("Bea", "Ada"));
	assert.ok(fun.shipName("Ada", "Bea").length > 1);
	assert.ok(fun.FORTUNES.includes(fun.pickOne(fun.FORTUNES, () => 0)));
	assert.ok(fun.CAT_FACTS.includes(fun.pickOne(fun.CAT_FACTS, () => 0)));
	assert.ok(fun.DOG_FACTS.includes(fun.pickOne(fun.DOG_FACTS, () => 0)));
});

test("hangman reveals letters and ends after six misses", () => {
	let state = hangman.newGame("bun");
	state = hangman.guess(state, "b");
	assert.equal(state.hit, true);
	assert.match(hangman.mask(state), /b/);
	for (const letter of ["x", "y", "z", "q", "w", "v"]) state = hangman.guess(state, letter);
	assert.equal(state.status, "lost");
	assert.equal(hangman.guess(state, "u").error, "over");
	assert.match(hangman.randomWord(() => 0), /^[a-z]{4,10}$/);
});

test("trivia deals every choice and grades the shuffled answer", () => {
	const dealt = trivia.deal(trivia.QUESTIONS[0], () => 0);
	assert.equal(dealt.choices.length, 4);
	assert.equal(dealt.choices.filter((choice) => choice.correct).length, 1);
	const correctIndex = dealt.choices.findIndex((choice) => choice.correct);
	rounds.openRound({ id: "round-1", userId: "user", correctIndex, now: 1_000 });
	assert.equal(rounds.takeRound("round-1", "other", 1_000).error, "not_yours");
	const taken = rounds.takeRound("round-1", "user", 1_000);
	assert.equal(rounds.grade(taken.round.correctIndex, correctIndex), true);
	assert.equal(rounds.takeRound("round-1", "user", 1_000).error, "expired");
});

test("button roles toggle and lock a group to one role", () => {
	const toggled = buttonRoles.planRoleToggle({
		mode: "toggle",
		roleIds: ["a", "b"],
		currentRoleIds: ["a"],
		clickedRoleId: "a",
	});
	assert.deepEqual(toggled, { add: [], remove: ["a"] });
	const unique = buttonRoles.planRoleToggle({
		mode: "unique",
		roleIds: ["a", "b"],
		currentRoleIds: ["a"],
		clickedRoleId: "b",
	});
	assert.deepEqual(unique.add, ["b"]);
	assert.deepEqual(unique.remove, ["a"]);
	const pairs = buttonRoles.parsePairs("Buns <@&123456789012345678> | Tea <@&223456789012345678>");
	assert.equal(pairs.pairs.length, 2);
});

test("counter names advance goals and respect the edit budget", () => {
	assert.equal(counters.nextGoal(120, 100, 50), 150);
	assert.equal(
		counters.renderCounterName({ kind: "goal", template: "{count} / {goal}", goal: 100, step: 50 }, 120),
		"120 / 150",
	);
	const budget = counters.createEditBudget(1_000);
	assert.equal(budget.can("chan", 0), true);
	budget.mark("chan", 0);
	assert.equal(budget.can("chan", 500), false);
	assert.equal(budget.can("chan", 1_000), true);
});

test("auto replies match words and ignore pieces of other words", () => {
	assert.equal(autoreply.matches("tea", "I want tea please", "contains"), true);
	assert.equal(autoreply.matches("tea", "I want a teapot", "contains"), false);
	assert.equal(autoreply.matches("hello", "hello there", "starts"), true);
	assert.equal(autoreply.matches("hello", "hello", "exact"), true);
	const parsed = autoreply.parseAutoReply(["--exact", "hi", "|", "hello"]);
	assert.equal(parsed.matchMode, "exact");
	assert.equal(parsed.response, "hello");
});

test("companions get hungry over time and slowmode parses", () => {
	const pet = companion.applyDecay({
		hunger: 80,
		happiness: 80,
		tendedAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
	});
	assert.equal(pet.hunger, 68);
	assert.equal(companion.cleanPetName("Mochi"), "Mochi");
	assert.equal(companion.cleanPetName(""), null);
	assert.equal(slowmode.parseSlowmode("off"), 0);
	assert.equal(slowmode.parseSlowmode("10s"), 10);
	assert.equal(slowmode.parseSlowmode("30"), 30);
	assert.equal(slowmode.parseSlowmode("7h"), null);
});
