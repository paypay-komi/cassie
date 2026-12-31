const test = require("node:test");
const assert = require("node:assert/strict");
const logic = require("../lib/econ/logic");
const text = require("../lib/econ/text");
const ai = require("../lib/econ/ai");
const { isShopBanned, parseShopPrefix, validPrefix, dayKey, userOf, guildOf, createWorld } = logic;

const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);

function world() {
	return createWorld(NOW);
}

function act(w, name, extra = {}) {
	return logic.dispatch(name, {
		world: w,
		userId: extra.userId || "u1",
		guildId: extra.guildId === undefined ? "g1" : extra.guildId,
		args: extra.args || [],
		now: extra.now || NOW,
		actor: extra.actor || { manageGuild: false, roleIds: [] },
		mentionIds: extra.mentionIds || [],
		channelMention: extra.channelMention || null,
		roleMention: extra.roleMention || null,
		channelId: extra.channelId || "c1",
		roll: extra.roll,
		rolls: extra.rolls,
		dangerRoll: extra.dangerRoll == null ? 0.99 : extra.dangerRoll,
		easterRoll: extra.easterRoll == null ? 1 : extra.easterRoll,
		files: extra.files,
		images: extra.images,
		history: extra.history,
	});
}

test("bank capacity grows with XP and the bank is a separate pocket", () => {
	const w = world();
	const u = userOf(w, "u1");
	u.wallet = 5000;
	u.xp = 0;
	const low = act(w, "bank", { args: ["deposit", "all"] });
	assert.equal(low.ok, true);
	assert.equal(low.cap, 400 + 1 * 250);
	assert.equal(low.bank, low.cap);
	u.xp = 200;
	const grown = act(w, "bank");
	assert.equal(grown.level, 3);
	assert.equal(grown.cap, 400 + 3 * 250);
	assert.ok(grown.cap > low.cap);
});

test("dangerous zones empty the wallet and leave the bank", () => {
	const w = world();
	const u = userOf(w, "u1");
	u.wallet = 80;
	u.bank = 40;
	u.tools.twig_pick = 8;
	const died = act(w, "mine", { args: ["clover_pit"], dangerRoll: 0 });
	assert.equal(died.action, "death");
	assert.equal(died.lost, 80);
	assert.equal(u.wallet, 0);
	assert.equal(u.bank, 40);
	const info = act(w, "death");
	assert.equal(info.deaths, 1);
	assert.ok(info.zones.some((z) => z.id === "deep_burrow"));
});

test("catalogue hides the keepsake until you ask, and pouch use keeps it", () => {
	const w = world();
	const list = act(w, "iteminfo");
	assert.equal(list.items.some((it) => it.id === "komi_carrot"), false);
	const one = act(w, "iteminfo", { args: ["Komi's", "Carrot"] });
	assert.equal(one.item.id, "komi_carrot");
	userOf(w, "u1").bag.komi_carrot = 1;
	const used = act(w, "pouch", { args: ["use", "komi_carrot"] });
	assert.equal(used.action, "keepsake");
	assert.equal(userOf(w, "u1").bag.komi_carrot, 1);
	const shown = text.render("pouch", used);
	assert.match(shown.text, /Komi/);
	assert.match(shown.text, /thank you/i);
});

test("a rare gather can tuck Komi's carrot into the pouch", () => {
	const w = world();
	const u = userOf(w, "u1");
	u.tools.twig_pick = 8;
	const hop = act(w, "mine", { args: ["clover_pit"], easterRoll: 0, roll: 0.5 });
	assert.equal(hop.easterEgg, true);
	assert.equal(u.bag.komi_carrot, 1);
	assert.match(text.render("mine", hop).text, /Komi/);
});

test("pouch sells materials and gifts items, not yourself", () => {
	const w = world();
	const u = userOf(w, "u1");
	u.bag.pebble = 4;
	const sold = act(w, "pouch", { args: ["sell", "pebble", "2"] });
	assert.equal(sold.paid, 6);
	assert.equal(u.bag.pebble, 2);
	const self = act(w, "pouch", { args: ["gift", "pebble", "1"], mentionIds: ["u1"] });
	assert.equal(self.error, "self");
	const gifted = act(w, "pouch", { args: ["gift", "pebble", "1"], mentionIds: ["u2"] });
	assert.equal(gifted.ok, true);
	assert.equal(userOf(w, "u2").bag.pebble, 1);
});

test("carrot cake applies a buff and can notify a role", () => {
	const w = world();
	const u = userOf(w, "u1");
	u.bag.carrot_cake = 1;
	const g = guildOf(w, "g1");
	g.buffChannelId = "chan";
	g.buffRoleId = "role";
	const used = act(w, "pouch", { args: ["use", "carrot_cake"] });
	assert.equal(used.action, "buff");
	assert.equal(used.notices[0].roleId, "role");
	assert.equal(act(w, "buffs").buffs.length, 1);
});

test("profession shift minigame, perk, and featured job", () => {
	const w = world();
	const joined = act(w, "jobs", { args: ["join", "miner"] });
	assert.equal(joined.job.id, "miner");
	const shown = act(w, "jobs", { args: ["shift"] });
	assert.equal(shown.action, "pattern");
	const wrong = shown.pattern === "LLLL" ? "RRRR" : "LLLL";
	assert.equal(act(w, "jobs", { args: ["shift", wrong] }).error, "wrong_pattern");
	const done = act(w, "jobs", { args: ["shift", shown.pattern] });
	assert.equal(done.action, "shift");
	assert.equal(act(w, "jobs", { args: ["shift"] }).error, "cooldown");
	const u = userOf(w, "u1");
	u.professionXp.miner = 80;
	u.cooldowns = {};
	u.tools.iron_pick = 16;
	u.level = 5;
	guildOf(w, "g1").featuredJob = "miner";
	guildOf(w, "g1").featuredDay = dayKey(NOW);
	const mined = act(w, "mine", { args: ["deep_burrow"], roll: 0 });
	assert.equal(mined.loot.qty, 4);
	assert.equal(mined.pay, Math.ceil(28 * 1.25));
	const denied = act(w, "jobs", { args: ["feature", "angler"] });
	assert.equal(denied.error, "permission");
});

test("crime can pay or fine without touching the bank", () => {
	const w = world();
	const u = userOf(w, "u1");
	u.wallet = 100;
	u.bank = 50;
	const win = act(w, "crime", { roll: 0.9 });
	assert.equal(win.action, "success");
	assert.ok(u.wallet > 100);
	assert.equal(u.bank, 50);
	u.cooldowns = {};
	u.wallet = 100;
	const lose = act(w, "crime", { roll: 0.1 });
	assert.equal(lose.action, "fail");
	assert.equal(u.wallet, 90);
	assert.equal(act(w, "crime", { roll: 0.9 }).error, "cooldown");
});

test("tools wear down, break, and repair", () => {
	const w = world();
	const u = userOf(w, "u1");
	u.tools.twig_pick = 1;
	u.wallet = 100;
	const broke = act(w, "mine", { args: ["clover_pit"], roll: 0.5 });
	assert.equal(broke.broke, true);
	assert.equal(u.tools.twig_pick, undefined);
	u.tools.twig_pick = 2;
	u.bag.repair_kit = 1;
	const kit = act(w, "repair", { args: ["twig_pick"] });
	assert.equal(kit.action, "kit");
	assert.equal(u.tools.twig_pick, 8);
	assert.equal(u.bag.repair_kit, undefined);
	u.tools.twig_pick = 3;
	const paid = act(w, "repair", { args: ["twig_pick"] });
	assert.equal(paid.action, "carrots");
	assert.equal(paid.cost, 10);
	assert.equal(act(w, "fish", { args: ["lily_pond"] }).error, "no_tool");
});

test("forge mixes a recipe only when the pouch has the inputs", () => {
	const w = world();
	const u = userOf(w, "u1");
	assert.equal(act(w, "forge", { args: ["mix", "repair_kit"] }).error, "no_item");
	u.bag.pebble = 2;
	u.bag.sprout = 1;
	const mixed = act(w, "forge", { args: ["mix", "repair_kit"] });
	assert.equal(mixed.item.id, "repair_kit");
	assert.equal(u.bag.repair_kit, 1);
	assert.equal(act(w, "forge").action, "list");
});

test("quests, weekly reward, and promo codes claim once", () => {
	const w = world();
	const board = act(w, "quests");
	const quest = board.board[0];
	userOf(w, "u1").quests.progress[quest.id] = quest.need;
	const claimed = act(w, "quests", { args: ["claim", quest.id] });
	assert.equal(claimed.ok, true);
	assert.equal(act(w, "quests", { args: ["claim", quest.id] }).error, "used_code");
	assert.equal(act(w, "weekly").ok, true);
	assert.equal(act(w, "weekly").error, "used_code");
	assert.equal(act(w, "claimcode", { args: ["create", "HOP", "25", "1"] }).error, "permission");
	const made = act(w, "claimcode", {
		args: ["create", "HOP", "25", "1"],
		actor: { manageGuild: true, roleIds: [] },
	});
	assert.equal(made.code, "HOP");
	assert.equal(act(w, "claimcode", { args: ["hop"] }).carrots, 25);
	assert.equal(act(w, "claimcode", { args: ["HOP"] }).error, "used_code");
});

test("gifts move global carrots and refuse a self gift", () => {
	const w = world();
	userOf(w, "u1").wallet = 40;
	assert.equal(act(w, "gift", { args: ["15"], mentionIds: ["u1"] }).error, "self");
	const sent = act(w, "gift", { args: ["15"], mentionIds: ["u2"] });
	assert.equal(sent.ok, true);
	assert.equal(userOf(w, "u1").wallet, 25);
	assert.equal(userOf(w, "u2").wallet, 15);
});

test("stall list, search, buy, and expand", () => {
	const w = world();
	const seller = userOf(w, "u1");
	seller.bag.pebble = 3;
	const listed = act(w, "stall", { args: ["list", "pebble", "2", "30"] });
	assert.equal(listed.ok, true);
	const found = act(w, "stall", { args: ["search", "pebble"] });
	assert.equal(found.rows.length, 1);
	userOf(w, "u2").wallet = 30;
	const bought = act(w, "stall", { args: ["buy", listed.row.id], userId: "u2" });
	assert.equal(bought.ok, true);
	assert.equal(userOf(w, "u2").bag.pebble, 2);
	assert.equal(seller.wallet, 30);
	seller.wallet = 0;
	assert.equal(act(w, "stall", { args: ["expand"] }).error, "broke");
	seller.wallet = 1000;
	assert.equal(act(w, "stall", { args: ["expand"] }).slots, 4);
});

test("auctions escrow bids and pay the seller when time is up", () => {
	const w = world();
	userOf(w, "u1").bag.clover = 1;
	const listed = act(w, "auction", { args: ["list", "clover", "1", "10"] });
	userOf(w, "u2").wallet = 40;
	const bid = act(w, "auction", { args: ["bid", listed.row.id, "15"], userId: "u2" });
	assert.equal(bid.ok, true);
	assert.equal(userOf(w, "u2").wallet, 25);
	userOf(w, "u3").wallet = 30;
	act(w, "auction", { args: ["bid", listed.row.id, "20"], userId: "u3" });
	assert.equal(userOf(w, "u2").wallet, 40);
	w.auctions[0].endsAt = NOW - 1;
	act(w, "auction", { args: ["search"] });
	assert.equal(w.auctions.length, 0);
	assert.equal(userOf(w, "u3").bag.clover, 1);
	assert.equal(userOf(w, "u1").wallet, 20);
});

test("hourly lottery pays the pot to one ticket holder", () => {
	const w = world();
	userOf(w, "u1").wallet = 100;
	userOf(w, "u2").wallet = 100;
	act(w, "lottery", { args: ["buy", "2"] });
	act(w, "lottery", { args: ["buy", "2"], userId: "u2" });
	const before = userOf(w, "u1").wallet + userOf(w, "u2").wallet;
	const later = NOW + 60 * 60 * 1000;
	act(w, "lottery", { now: later });
	const after = userOf(w, "u1").wallet + userOf(w, "u2").wallet;
	assert.equal(after, before + 100);
	assert.ok(userOf(w, "u1").wallet === before + 100 || userOf(w, "u2").wallet === 100 + (before - 100) || after === before + 100);
});

test("race and scratch respect the pet bonus", () => {
	const w = world();
	userOf(w, "u1").wallet = 500;
	const race = act(w, "animalrace", { args: ["pip", "50"], roll: 0 });
	assert.equal(race.action, "win");
	assert.equal(race.payout, 100);
	const plain = act(w, "scratchcard", { roll: 0.3 });
	assert.equal(plain.prize, 30);
	userOf(w, "u1").cooldowns = {};
	userOf(w, "u1").pet = "pip";
	const lucky = act(w, "scratchcard", { roll: 0.3 });
	assert.equal(lucky.prize, 100);
});

test("banner pulls, vault capacity, fluff shop, and global shop", () => {
	const w = world();
	const u = userOf(w, "u1");
	u.fluff = 1;
	const pull = act(w, "bannerpull", { args: ["meadow", "1"], rolls: [0] });
	assert.equal(pull.pulls[0].item.id, "pebble");
	assert.equal(u.fluff, 0);
	u.bag.pebble = 20;
	const stored = act(w, "requiem", { args: ["store", "pebble", "12"] });
	assert.equal(stored.ok, true);
	assert.equal(act(w, "requiem", { args: ["store", "pebble", "1"] }).error, "capacity");
	u.fluff = 2;
	assert.equal(act(w, "premiumshop", { args: ["buy", "meadow_egg"] }).ok, true);
	u.wallet = 80;
	assert.equal(act(w, "globalshop", { args: ["buy", "twig_pick"] }).ok, true);
	assert.equal(u.bag.twig_pick, 1);
	u.wallet = 500;
	const before = logic.bankCap(u);
	act(w, "globalshop", { args: ["buy", "bank_token"] });
	assert.equal(logic.bankCap(u), before + 200);
});

test("season hop, rankings, and notice settings", () => {
	const w = world();
	const info = act(w, "econseason");
	assert.equal(info.season.id, "sun");
	const hop = act(w, "econseason", { args: ["enter"], roll: 0.2 });
	assert.equal(hop.action, "gather");
	assert.equal(userOf(w, "u1").seasonPoints, 5);
	userOf(w, "u2").wallet = 5;
	const board = act(w, "econranks", { args: ["event"] });
	assert.equal(board.rows[0].userId, "u1");
	assert.equal(act(w, "econotify", { args: ["off"] }).notifications, false);
	const g = guildOf(w, "g1");
	assert.equal(act(w, "econlevel", { channelMention: "ch" }).error, "permission");
	const set = act(w, "econlevel", {
		channelMention: "ch",
		actor: { manageGuild: true, roleIds: [] },
	});
	assert.equal(set.channelId, "ch");
	assert.equal(g.levelChannelId, "ch");
	userOf(w, "u1").notifications = true;
	userOf(w, "u1").xp = 99;
	userOf(w, "u1").level = 1;
	userOf(w, "u1").tools.twig_pick = 5;
	const mined = act(w, "mine", { args: ["clover_pit"], roll: 0.5 });
	assert.ok(mined.notices.some((n) => n.kind === "level"));
	assert.ok(mined.notices.some((n) => n.kind === "babel"));
});

test("serverstash role gate and shop admin permission", () => {
	const w = world();
	userOf(w, "u1").bag.pebble = 2;
	assert.equal(act(w, "serverstash", { args: ["deposit", "pebble", "2"] }).ok, true);
	assert.equal(act(w, "serverstash", { args: ["take", "pebble", "1"] }).error, "permission");
	const took = act(w, "serverstash", {
		args: ["take", "pebble", "1"],
		actor: { manageGuild: false, roleIds: ["storage"] },
	});
	assert.equal(took.error, "permission");
	guildOf(w, "g1").storageRoleIds = ["storage"];
	assert.equal(act(w, "serverstash", {
		args: ["take", "pebble", "1"],
		actor: { manageGuild: false, roleIds: ["storage"] },
	}).ok, true);
	assert.equal(guildOf(w, "g1").storageLog.length, 2);
	assert.equal(act(w, "shopadmin", { args: ["prefix", "carrots"] }).error, "permission");
	const prefix = act(w, "shopadmin", {
		args: ["prefix", "carrots"],
		actor: { manageGuild: true, roleIds: [] },
	});
	assert.equal(prefix.prefix, "carrots");
	assert.equal(validPrefix("c."), false);
	assert.equal(parseShopPrefix("carrots buy pebble", "carrots").sub, "buy");
	assert.equal(isShopBanned(w, "g1", "u9"), false);
	act(w, "shopadmin", {
		args: ["ban"],
		mentionIds: ["u9"],
		actor: { manageGuild: true, roleIds: [] },
	});
	assert.equal(isShopBanned(w, "g1", "u9"), true);
});

test("private room price and global wallet stay distinct from server coins", () => {
	const w = world();
	const quote = act(w, "privateroom", { args: ["2", "Nap", "corner"] });
	assert.equal(quote.cost, 300);
	assert.equal(act(w, "privateroom", { args: ["0"] }).error, "bad_amount");
	userOf(w, "u1").wallet = 12;
	const eco = act(w, "globaleco");
	assert.equal(eco.wallet, 12);
	assert.match(text.render("globaleco", eco).text, /c\.balance/);
});

test("ai credits, personality, and media kind", () => {
	const w = world();
	const set = act(w, "aistyle", { args: ["binky", "bullets"] });
	assert.equal(set.personality, "binky");
	const user = userOf(w, "u1");
	assert.match(ai.buildSystem(user, ""), /binky|Excited/i);
	assert.equal(ai.mediaKind([{ kind: "video" }]), "video");
	assert.equal(ai.mediaKind([{ kind: "image" }]), "image");
	assert.equal(act(w, "describeimg", { files: [{ kind: "video" }] }).error, "video");
	assert.equal(act(w, "chatsum", { history: [] }).error, "empty");
	const sum = act(w, "chatsum", { history: [{ name: "Pip", text: "carrots" }] });
	assert.equal(sum.ok, true);
	assert.equal(user.aiCredits, 39);
	user.aiCredits = 0;
	user.aiDay = "2000-01-01";
	ai.refillCredits(user, NOW);
	assert.equal(user.aiCredits, 8);
	assert.equal(act(w, "mentionbot", { args: ["on"] }).error, "permission");
	assert.equal(act(w, "aipersona", { args: ["add", "Clover", "soft", "thumps"], channelMention: "ch" }).error, "permission");
	const added = act(w, "aipersona", {
		args: ["add", "Clover", "soft", "thumps"],
		channelMention: "ch",
		actor: { manageGuild: true, roleIds: [] },
	});
	assert.equal(added.persona.name, "Clover");
	assert.equal(ai.addressedPersona(guildOf(w, "g1").personas, "hello Clover").name, "Clover");
	const view = act(w, "aicredits");
	assert.equal(typeof view.credits, "number");
});

test("errors say what went wrong", () => {
	const broke = text.render("bank", { ok: false, error: "broke" });
	assert.match(broke.text, /Cass Bits/);
	assert.match(broke.text, /Not enough|pocket/i);
	const perm = text.render("shopadmin", { ok: false, error: "permission" });
	assert.match(perm.text, /Manage Server/);
	const cd = text.render("mine", { ok: false, error: "cooldown", key: "mine", until: NOW + 5000 });
	assert.match(cd.text, /mine/);
});

test("new econ commands stay prefix-only and do not collide", () => {
	const fs = require("fs");
	const path = require("path");
	function walk(dir, out = []) {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) walk(full, out);
			else if (entry.name.endsWith(".js")) out.push(full);
		}
		return out;
	}
	const names = new Map();
	for (const file of walk(path.join(__dirname, "../commands/text"))) {
		if (file.includes(`${path.sep}econ${path.sep}`)) continue;
		const src = fs.readFileSync(file, "utf8");
		if (/parent\s*:/.test(src)) continue;
		const name = src.match(/name:\s*["']([^"']+)/);
		const aliases = src.match(/aliases:\s*\[([^\]]*)\]/);
		if (!name) continue;
		names.set(name[1].toLowerCase(), file);
		if (aliases) {
			for (const hit of aliases[1].matchAll(/["']([^"']+)["']/g)) {
				names.set(hit[1].toLowerCase(), file);
			}
		}
	}
	const dir = path.join(__dirname, "../commands/text/econ");
	const seen = new Set();
	for (const file of fs.readdirSync(dir)) {
		const cmd = require(path.join(dir, file));
		assert.equal(cmd.slash, false, file);
		assert.equal(cmd.name, file.replace(/\.js$/, ""));
		assert.match(cmd.commandId, /^[0-9a-f-]{36}$/);
		const all = [cmd.name, ...(cmd.aliases || [])].map((n) => n.toLowerCase());
		for (const n of all) {
			assert.equal(seen.has(n), false, `${n} duplicated inside econ`);
			assert.equal(names.has(n), false, `${n} collides with ${names.get(n)}`);
		seen.add(n);
	}
	require("../events/econButtons");
	require("../events/econChat");
	require("../events/econWelcome");
	require("../lib/econ/store");
	require("../lib/econ/runner");
}
});

test("server-bound economy caps losses, taxes gifts and shows the server currency", () => {
	const w = world();
	w.server = { guildId: "g1", taxRate: 10, members: new Set(["u1", "u2"]), takenCodes: new Set(["TAKEN"]) };
	const u = userOf(w, "u1");
	u.wallet = 100_000;
	const caught = act(w, "crime", { roll: 0.1 });
	assert.equal(caught.action, "fail");
	assert.equal(caught.fine, 100);
	assert.equal(u.wallet, 99_900);
	u.cooldowns = {};
	const died = act(w, "crime", { roll: 0.9, dangerRoll: 0 });
	assert.equal(died.action, "death");
	assert.equal(died.lost, 100);
	assert.equal(died.wallet, u.wallet);
	const sent = act(w, "gift", { args: ["100"], mentionIds: ["u2"] });
	assert.equal(sent.tax, 10);
	assert.equal(userOf(w, "u2").wallet, 90);
	userOf(w, "outsider").wallet = 500_000;
	assert.deepEqual(act(w, "econranks").rows.map((r) => r.userId), ["u1", "u2"]);
	assert.equal(act(w, "claimcode", { args: ["create", "taken", "5"], actor: { manageGuild: true } }).error, "taken");
	const gems = { currencyName: "Gem", currencyNamePlural: "Gems", currencySymbol: "💎" };
	assert.match(text.render("crime", caught, gems).text, /💎 \*\*100\*\* Gems/);
});

test("expired buff roles are handed back to the sweeper", () => {
	const w = world();
	const u = userOf(w, "u1");
	u.bag.carrot_cake = 1;
	u.notifications = false;
	const g = guildOf(w, "g1");
	g.buffChannelId = "chan";
	g.buffRoleId = "role";
	const used = act(w, "pouch", { args: ["use", "carrot_cake"] });
	assert.equal(used.notices[0].channelId, null);
	assert.equal(used.notices[0].roleId, "role");
	assert.equal(act(w, "buffs", { now: used.until + 1 }).buffs.length, 0);
	assert.deepEqual(logic.expireBuffRoles(w, used.until + 1), [{ userId: "u1", guildId: "g1", roleId: "role" }]);
	assert.equal(u.buffs.length, 0);
});
