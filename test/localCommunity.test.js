const test = require("node:test");
const assert = require("node:assert/strict");

const rankCard = require("../lib/rankCard");
const shop = require("../lib/shop");
const profile = require("../lib/profile");
const giveaways = require("../lib/giveaways");
const polls = require("../lib/polls");
const suggestions = require("../lib/suggestions");
const buttonRoles = require("../lib/buttonRoles");
const autoreply = require("../lib/autoreply");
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

test("shop buys roll back when the buyer cannot pay", async () => {
	const state = {
		items: [{ id: "item", enabled: true, name: "Cookie", price: 20, stock: 2, maxOwn: null, sellPrice: 5 }],
		users: [{ guildId: "g", userId: "u", balance: 10, totalSpent: 0, totalEarned: 0 }],
		stacks: [],
		txns: [],
	};
	const clone = () => JSON.parse(JSON.stringify(state));
	function api() {
		return {
			shopItem: {
				findUnique: async ({ where }) => state.items.find((item) => item.id === where.id) || null,
				updateMany: async ({ where, data }) => {
					const item = state.items.find((row) => row.id === where.id);
					if (!item || (where.enabled === true && !item.enabled)) return { count: 0 };
					if (where.stock?.gte != null && !(item.stock >= where.stock.gte)) return { count: 0 };
					if (data.stock?.decrement) item.stock -= data.stock.decrement;
					if (data.stock?.increment) item.stock += data.stock.increment;
					return { count: 1 };
				},
			},
			guildEconomyUser: {
				upsert: async () => state.users[0],
				findUnique: async () => state.users[0],
				updateMany: async ({ where, data }) => {
					const user = state.users[0];
					if (where.balance?.gte != null && user.balance < where.balance.gte) return { count: 0 };
					if (data.balance?.decrement) user.balance -= data.balance.decrement;
					if (data.totalSpent?.increment) user.totalSpent += data.totalSpent.increment;
					return { count: 1 };
				},
			},
			inventoryStack: {
				findUnique: async () => state.stacks[0] || null,
				upsert: async ({ create }) => {
					state.stacks[0] = { ...create };
					return state.stacks[0];
				},
			},
			guildEconomyTransaction: { create: async ({ data }) => state.txns.push(data) },
		};
	}
	const prisma = {
		$transaction: async (fn) => {
			const snap = clone();
			try {
				return await fn(api());
			} catch (err) {
				state.items = snap.items;
				state.users = snap.users;
				state.stacks = snap.stacks;
				state.txns = snap.txns;
				throw err;
			}
		},
	};
	const result = await shop.buyItem(prisma, null, {
		guildId: "g",
		userId: "u",
		item: state.items[0],
		quantity: 1,
	});
	assert.equal(result.error, "broke");
	assert.equal(state.items[0].stock, 2);
	assert.equal(state.users[0].balance, 10);
	assert.equal(state.stacks.length, 0);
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

test("auto replies match words and ignore pieces of other words", () => {
	assert.equal(autoreply.matches("tea", "I want tea please", "contains"), true);
	assert.equal(autoreply.matches("tea", "I want a teapot", "contains"), false);
	assert.equal(autoreply.matches("hello", "hello there", "starts"), true);
	assert.equal(autoreply.matches("hello", "hello", "exact"), true);
	const parsed = autoreply.parseAutoReply(["--exact", "hi", "|", "hello"]);
	assert.equal(parsed.matchMode, "exact");
	assert.equal(parsed.response, "hello");
});

test("slowmode parses durations and off", () => {
	assert.equal(slowmode.parseSlowmode("off"), 0);
	assert.equal(slowmode.parseSlowmode("10s"), 10);
	assert.equal(slowmode.parseSlowmode("30"), 30);
	assert.equal(slowmode.parseSlowmode("7h"), null);
});
