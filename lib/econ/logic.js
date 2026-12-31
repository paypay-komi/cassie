/**
 * Pure burrow-economy rules. The pouch and progress are cross-server.
 * When store.mutateServer() sets world.server, wallet and bank are the
 * server's own currency. The bank is safe when a dangerous zone hits the wallet.
 */

const cat = require("./catalog");

const DAY = 86_400_000;

function createWorld(now = 0) {
	return {
		now,
		users: {},
		market: [],
		auctions: [],
		lottery: {},
		codes: {},
		claims: {},
		guilds: {},
		rooms: [],
		sessions: [],
		seq: 1,
	};
}

function blankUser(userId) {
	return {
		userId,
		wallet: 0,
		bank: 0,
		bankBonus: 0,
		xp: 0,
		level: 1,
		fluff: 0,
		pet: null,
		cosmetic: null,
		profession: null,
		professionXp: {},
		bag: {},
		tools: {},
		vault: {},
		buffs: [],
		cooldowns: {},
		quests: { day: "", week: "", daily: [], weekly: [], progress: {}, claimed: [] },
		weeklyClaimed: "",
		notifications: true,
		deaths: 0,
		lastDeathLoss: 0,
		stallSlots: cat.STALL_START,
		babelFloor: 0,
		seasonPoints: 0,
		personality: null,
		replyStyle: null,
		aiCredits: 40,
		aiUsed: 0,
		aiDay: "",
		pendingShift: null,
	};
}

function blankGuild(guildId) {
	return {
		guildId,
		levelChannelId: null,
		buffChannelId: null,
		buffRoleId: null,
		babelChannelId: null,
		shopPrefix: null,
		chatbotOn: false,
		chatbotPersona: "",
		featuredJob: null,
		featuredDay: "",
		storage: {},
		storageRoleIds: [],
		storageLog: [],
		shopBans: [],
		shopLog: [],
		personas: [],
	};
}

function userOf(world, userId) {
	if (!world.users[userId]) world.users[userId] = blankUser(userId);
	return world.users[userId];
}

function guildOf(world, guildId) {
	if (!guildId) return null;
	if (!world.guilds[guildId]) world.guilds[guildId] = blankGuild(guildId);
	return world.guilds[guildId];
}

function nextId(world, prefix) {
	world.seq += 1;
	return `${prefix}${world.seq}`;
}

function hash(seed) {
	let h = 2166136261;
	const str = String(seed);
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

function rollOf(roll) {
	if (typeof roll === "number" && Number.isFinite(roll)) {
		return Math.min(0.999999, Math.max(0, roll));
	}
	return Math.random();
}

function dayKey(ms) {
	return new Date(ms).toISOString().slice(0, 10);
}

function weekKey(ms) {
	const d = new Date(ms);
	const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
	const day = utc.getUTCDay() || 7;
	utc.setUTCDate(utc.getUTCDate() + 4 - day);
	const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
	const week = Math.ceil(((utc - yearStart) / DAY + 1) / 7);
	return `${utc.getUTCFullYear()}-W${week}`;
}

function hourKey(ms) {
	return new Date(ms).toISOString().slice(0, 13);
}

function levelFor(xp) {
	return 1 + Math.floor((xp || 0) / cat.XP_PER_LEVEL);
}

function bankCap(user) {
	return cat.BANK_BASE + levelFor(user.xp) * cat.BANK_PER_LEVEL + (user.bankBonus || 0);
}

function syncLevel(user, guild) {
	const before = user.level;
	const next = levelFor(user.xp);
	user.level = next;
	const notices = [];
	// Quiet buns still level up. They just don't thump the notice channel.
	if (user.notifications !== false && next > before) {
		notices.push({
			kind: "level",
			userId: user.userId,
			level: next,
			channelId: guild?.levelChannelId || null,
		});
	}
	const floor = Math.floor(next / 2);
	if (floor > user.babelFloor) {
		user.babelFloor = floor;
		if (user.notifications !== false) {
			notices.push({
				kind: "babel",
				userId: user.userId,
				floor,
				channelId: guild?.babelChannelId || null,
			});
		}
	}
	return notices;
}

function grantXp(user, guild, amount) {
	user.xp += amount;
	return syncLevel(user, guild);
}

function addWallet(user, amount, track) {
	const gain = Math.max(0, Math.floor(amount));
	// Never shrink a server balance that is already above the cap.
	user.wallet = Math.max(user.wallet, Math.min(cat.WALLET_CAP, user.wallet + gain));
	if (track && gain) bump(user, "earn", gain, user._now || 0);
	return gain;
}

function charge(user, amount) {
	if (user.wallet < amount) return false;
	user.wallet -= amount;
	return true;
}

function addBag(user, id, qty) {
	const next = (user.bag[id] || 0) + qty;
	if (next <= 0) delete user.bag[id];
	else user.bag[id] = next;
}

function takeBag(user, id, qty) {
	if ((user.bag[id] || 0) < qty) return false;
	addBag(user, id, -qty);
	return true;
}

function ready(user, key, now) {
	const until = user.cooldowns[key] || 0;
	if (until > now) return { ok: false, error: "cooldown", until, key };
	return { ok: true };
}

function setCd(user, key, now, ms) {
	user.cooldowns[key] = now + ms;
}

function activeBuffs(user, now) {
	// Expired buffs that hold a role stay until the sweeper takes the role back.
	user.buffs = (user.buffs || []).filter((b) => b.until > now || b.roleId);
	return user.buffs.filter((b) => b.until > now);
}

function expireBuffRoles(world, now) {
	const due = [];
	for (const user of Object.values(world.users)) {
		const list = user.buffs || [];
		const expired = list.filter((b) => b.roleId && b.until <= now);
		if (!expired.length) continue;
		user.buffs = list.filter((b) => b.until > now);
		for (const b of expired) {
			const still = user.buffs.some((o) => o.roleId === b.roleId && o.guildId === b.guildId);
			if (!still) due.push({ userId: user.userId, guildId: b.guildId, roleId: b.roleId });
		}
	}
	return due;
}

function hasBuff(user, now, id) {
	return activeBuffs(user, now).some((b) => b.id === id);
}

function applyBuff(user, guild, id, now) {
	const until = now + cat.BUFF_MS;
	activeBuffs(user, now);
	user.buffs = user.buffs.filter((b) => b.id !== id || (b.roleId && b.guildId !== guild?.guildId));
	const buff = { id, until };
	if (guild?.buffRoleId) Object.assign(buff, { guildId: guild.guildId, roleId: guild.buffRoleId });
	user.buffs.push(buff);
	const notices = [];
	const channelId = user.notifications !== false ? guild?.buffChannelId || null : null;
	// The role is a server reward, so it is granted even when notices are off.
	if (channelId || guild?.buffRoleId) {
		notices.push({
			kind: "buff",
			userId: user.userId,
			buffId: id,
			buffName: id === "sugar" ? "Sugar Rush" : "Lucky Paws",
			channelId,
			roleId: guild.buffRoleId,
			until,
		});
	}
	return { until, notices };
}

function pickWeighted(entries, roll) {
	const total = entries.reduce((sum, e) => sum + e.weight, 0);
	if (!total) return null;
	let x = rollOf(roll) * total;
	for (const entry of entries) {
		x -= entry.weight;
		if (x <= 0) return entry;
	}
	return entries[entries.length - 1];
}

function pickN(list, n, seed) {
	const copy = list.slice();
	const out = [];
	let h = hash(seed);
	while (out.length < n && copy.length) {
		h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
		out.push(copy.splice(h % copy.length, 1)[0]);
	}
	return out;
}

function parseAmount(token, available) {
	if (token == null || token === "") return { error: "bad_amount" };
	if (String(token).toLowerCase() === "all") return { amount: available };
	const n = Number(token);
	if (!Number.isInteger(n) || n <= 0 || n > cat.WALLET_CAP) return { error: "bad_amount" };
	return { amount: n };
}

function jobById(id) {
	return cat.JOBS.find((j) => j.id === id) || null;
}

function jobForActivity(kind) {
	return cat.JOBS.find((j) => j.activity === kind) || null;
}

function professionLevel(user, jobId) {
	return 1 + Math.floor((user.professionXp[jobId] || 0) / 40);
}

function perkOn(user, kind) {
	const job = jobForActivity(kind);
	if (!job || user.profession !== job.id) return false;
	return professionLevel(user, job.id) >= cat.PERK_LEVEL;
}

function featuredJobId(world, ctx) {
	const g = ctx.guildId ? world.guilds[ctx.guildId] : null;
	const day = dayKey(ctx.now);
	if (g?.featuredJob && g.featuredDay === day && jobById(g.featuredJob)) return g.featuredJob;
	return cat.JOBS[hash(day) % cat.JOBS.length].id;
}

function ensureQuests(user, now) {
	const day = dayKey(now);
	const week = weekKey(now);
	user._now = now;
	if (user.quests.day !== day) {
		user.quests.day = day;
		user.quests.daily = pickN(cat.DAILY_QUESTS, 3, day).map((q) => ({
			id: `d-${q.id}`,
			key: q.key,
			need: q.need,
			label: q.label,
		}));
		user.quests.progress = Object.fromEntries(
			Object.entries(user.quests.progress || {}).filter(([k]) => !k.startsWith("d-")),
		);
		user.quests.claimed = (user.quests.claimed || []).filter((id) => !id.startsWith("d-"));
	}
	if (user.quests.week !== week) {
		user.quests.week = week;
		user.quests.weekly = pickN(cat.WEEKLY_QUESTS, 3, week).map((q) => ({
			id: `w-${q.id}`,
			key: q.key,
			need: q.need,
			label: q.label,
		}));
		user.quests.progress = Object.fromEntries(
			Object.entries(user.quests.progress || {}).filter(([k]) => !k.startsWith("w-")),
		);
		user.quests.claimed = (user.quests.claimed || []).filter((id) => !id.startsWith("w-"));
	}
}

function bump(user, key, n, now) {
	if (now) ensureQuests(user, now);
	const add = Math.max(0, n);
	for (const q of user.quests.daily || []) {
		if (q.key === key) user.quests.progress[q.id] = (user.quests.progress[q.id] || 0) + add;
	}
	for (const q of user.quests.weekly || []) {
		if (q.key === key) user.quests.progress[q.id] = (user.quests.progress[q.id] || 0) + add;
	}
}

function equipBest(user, toolType) {
	const held = Object.entries(user.tools).some(([id, dur]) => {
		const item = cat.ITEMS[id];
		return item && item.toolType === toolType && dur > 0;
	});
	if (held) return;
	let best = null;
	for (const [id, qty] of Object.entries(user.bag)) {
		const item = cat.ITEMS[id];
		if (!item || item.toolType !== toolType || qty < 1) continue;
		if (!best || item.tier > best.tier) best = item;
	}
	if (!best) return;
	takeBag(user, best.id, 1);
	user.tools[best.id] = best.durability;
}

function pickTool(user, toolType, minTier) {
	if (!toolType) return { none: true };
	equipBest(user, toolType);
	let best = null;
	for (const [id, dur] of Object.entries(user.tools)) {
		const item = cat.ITEMS[id];
		if (!item || item.toolType !== toolType || dur <= 0 || item.tier < minTier) continue;
		if (!best || item.tier > best.item.tier) best = { id, item, durability: dur };
	}
	return best;
}

function wearTool(user, tool) {
	if (!tool || tool.none) return { broke: false, tool: null };
	const left = tool.durability - 1;
	if (left <= 0) {
		delete user.tools[tool.id];
		return { broke: true, tool: tool.item };
	}
	user.tools[tool.id] = left;
	return { broke: false, tool: tool.item, left };
}

function requireGuild(ctx) {
	if (!ctx.guildId) return { ok: false, error: "no_guild" };
	return null;
}

function requireManage(ctx) {
	if (!ctx.actor?.manageGuild) return { ok: false, error: "permission" };
	return null;
}

function bank(world, ctx) {
	const u = userOf(world, ctx.userId);
	syncLevel(u, guildOf(world, ctx.guildId));
	const sub = (ctx.args[0] || "info").toLowerCase();
	const cap = bankCap(u);
	if (sub === "info" || sub === "balance") {
		return { ok: true, action: "info", wallet: u.wallet, bank: u.bank, cap, level: u.level, xp: u.xp };
	}
	if (sub !== "deposit" && sub !== "withdraw") return { ok: false, error: "usage" };
	if (sub === "deposit") {
		const parsed = parseAmount(ctx.args[1] || "all", u.wallet);
		if (parsed.error) return { ok: false, error: parsed.error };
		const room = cap - u.bank;
		if (room <= 0) return { ok: false, error: "capacity", cap };
		const amount = Math.min(parsed.amount, u.wallet, room);
		if (amount <= 0) return { ok: false, error: "broke" };
		u.wallet -= amount;
		u.bank += amount;
		return { ok: true, action: "deposit", amount, wallet: u.wallet, bank: u.bank, cap };
	}
	const parsed = parseAmount(ctx.args[1] || "all", u.bank);
	if (parsed.error) return { ok: false, error: parsed.error };
	const amount = Math.min(parsed.amount, u.bank, world.server ? Math.max(0, cat.WALLET_CAP - u.wallet) : Infinity);
	if (amount <= 0) return { ok: false, error: "broke" };
	u.bank -= amount;
	u.wallet += amount;
	return { ok: true, action: "withdraw", amount, wallet: u.wallet, bank: u.bank, cap };
}

function death(world, ctx) {
	const u = userOf(world, ctx.userId);
	const zones = [];
	for (const [kind, list] of Object.entries(cat.ZONES)) {
		for (const zone of list) {
			if (zone.danger > 0) zones.push({ kind, id: zone.id, name: zone.name, danger: zone.danger });
		}
	}
	return {
		ok: true,
		action: "info",
		deaths: u.deaths,
		lastDeathLoss: u.lastDeathLoss,
		wallet: u.wallet,
		bank: u.bank,
		zones,
	};
}

function iteminfo(world, ctx) {
	const q = ctx.args.join(" ").trim();
	if (!q) {
		return {
			ok: true,
			action: "list",
			items: Object.values(cat.ITEMS)
			.filter((it) => it.type !== "keepsake")
			.map((it) => ({ id: it.id, name: it.name, type: it.type, sell: it.sell })),
		};
	}
	const item = cat.findItem(q);
	if (!item) return { ok: false, error: "not_found", query: q };
	return { ok: true, action: "info", item };
}

function pouch(world, ctx) {
	const u = userOf(world, ctx.userId);
	const g = guildOf(world, ctx.guildId);
	const sub = (ctx.args[0] || "list").toLowerCase();
	if (sub === "list") {
		const rows = Object.entries(u.bag).map(([id, qty]) => ({
			id,
			qty,
			name: cat.ITEMS[id]?.name || id,
		}));
		return { ok: true, action: "list", rows, pet: u.pet, cosmetic: u.cosmetic };
	}
	const item = cat.findItem(ctx.args[1]);
	if (!item) return { ok: false, error: "not_found" };
	if (sub === "sell") {
		const parsed = parseAmount(ctx.args[2] || "1", u.bag[item.id] || 0);
		if (parsed.error) return { ok: false, error: parsed.error };
		if (!item.sell) return { ok: false, error: "unsellable", item };
		if (!takeBag(u, item.id, parsed.amount)) return { ok: false, error: "no_item", item };
		const paid = addWallet(u, item.sell * parsed.amount, true);
		return { ok: true, action: "sell", item, qty: parsed.amount, paid, wallet: u.wallet };
	}
	if (sub === "gift") {
		const target = ctx.mentionIds?.[0];
		if (!target) return { ok: false, error: "usage" };
		if (target === ctx.userId) return { ok: false, error: "self" };
		const parsed = parseAmount(ctx.args[2] || "1", u.bag[item.id] || 0);
		if (parsed.error) return { ok: false, error: parsed.error };
		if (!takeBag(u, item.id, parsed.amount)) return { ok: false, error: "no_item", item };
		addBag(userOf(world, target), item.id, parsed.amount);
		bump(u, "gift", 1, ctx.now);
		return { ok: true, action: "gift", item, qty: parsed.amount, target };
	}
	if (sub !== "use") return { ok: false, error: "usage" };
	if (!takeBag(u, item.id, 1)) return { ok: false, error: "no_item", item };
	if (item.type === "buff") {
		const applied = applyBuff(u, g, item.buff, ctx.now);
		return { ok: true, action: "buff", item, until: applied.until, notices: applied.notices };
	}
	if (item.type === "egg") {
		if (u.pet) {
			addBag(u, item.id, 1);
			return { ok: false, error: "have_pet", pet: u.pet };
		}
		const pet = cat.PETS[Math.floor(rollOf(ctx.roll) * cat.PETS.length)];
		u.pet = pet.id;
		return { ok: true, action: "hatch", item, pet };
	}
	if (item.type === "cosmetic") {
		u.cosmetic = item.id;
		return { ok: true, action: "wear", item };
	}
	if (item.type === "keepsake") {
		addBag(u, item.id, 1);
		return { ok: true, action: "keepsake", item };
	}
	if (item.type === "kit") {
		addBag(u, item.id, 1);
		return { ok: false, error: "use_repair", item };
	}
	addBag(u, item.id, 1);
	return { ok: false, error: "unsellable", item };
}

function jobs(world, ctx) {
	const u = userOf(world, ctx.userId);
	const g = guildOf(world, ctx.guildId);
	const sub = (ctx.args[0] || "info").toLowerCase();
	const featured = featuredJobId(world, ctx);
	if (sub === "info" || sub === "list") {
		return {
			ok: true,
			action: "info",
			profession: u.profession,
			level: u.profession ? professionLevel(u, u.profession) : 0,
			xp: u.professionXp,
			featured,
			jobs: cat.JOBS,
			pending: u.pendingShift && u.pendingShift.until > ctx.now ? u.pendingShift.pattern : null,
		};
	}
	if (sub === "perks") {
		return {
			ok: true,
			action: "perks",
			jobs: cat.JOBS.map((job) => ({
				...job,
				level: professionLevel(u, job.id),
				active: u.profession === job.id && professionLevel(u, job.id) >= cat.PERK_LEVEL,
			})),
		};
	}
	if (sub === "featured" || sub === "feature") {
		if (sub === "feature") {
			const denied = requireManage(ctx) || requireGuild(ctx);
			if (denied) return denied;
			const job = jobById(String(ctx.args[1] || "").toLowerCase());
			if (!job) return { ok: false, error: "not_found" };
			g.featuredJob = job.id;
			g.featuredDay = dayKey(ctx.now);
			return { ok: true, action: "featured-set", job, day: g.featuredDay };
		}
		const job = jobById(featured);
		return { ok: true, action: "featured", job };
	}
	if (sub === "join") {
		const job = jobById(String(ctx.args[1] || "").toLowerCase());
		if (!job) return { ok: false, error: "not_found" };
		u.profession = job.id;
		return { ok: true, action: "join", job, level: professionLevel(u, job.id) };
	}
	if (sub !== "shift") return { ok: false, error: "usage" };
	if (!u.profession) return { ok: false, error: "no_job" };
	const job = jobById(u.profession);
	const guess = String(ctx.args[1] || "").toUpperCase().replace(/[^LRB]/g, "");
	if (!u.pendingShift || u.pendingShift.until < ctx.now) {
		const cd = ready(u, "shift", ctx.now);
		if (!cd.ok) return cd;
		const pattern = patternFor(ctx.userId, ctx.now);
		u.pendingShift = { pattern, until: ctx.now + 120000, job: job.id };
		if (guess && guess === pattern) return finishShift(world, ctx, u, job, featured);
		return { ok: true, action: "pattern", pattern, job };
	}
	if (!guess) return { ok: true, action: "pattern", pattern: u.pendingShift.pattern, job };
	if (guess !== u.pendingShift.pattern) {
		return { ok: false, error: "wrong_pattern", pattern: u.pendingShift.pattern };
	}
	return finishShift(world, ctx, u, job, featured);
}

function patternFor(userId, now) {
	const alphabet = ["L", "R", "B"];
	let h = hash(`${userId}:${Math.floor(now / 60000)}`);
	let pattern = "";
	for (let i = 0; i < 4; i++) {
		h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
		pattern += alphabet[h % 3];
	}
	return pattern;
}

function finishShift(world, ctx, u, job, featured) {
	u.pendingShift = null;
	setCd(u, "shift", ctx.now, cat.SHIFT_MS);
	u.professionXp[job.id] = (u.professionXp[job.id] || 0) + 12;
	let pay = 35;
	if (featured === job.id) pay = Math.ceil(pay * 1.25);
	if (professionLevel(u, job.id) >= cat.PERK_LEVEL) pay += 10;
	const notices = grantXp(u, guildOf(world, ctx.guildId), 15);
	addWallet(u, pay, true);
	bump(u, job.activity, 1, ctx.now);
	return {
		ok: true,
		action: "shift",
		job,
		pay,
		wallet: u.wallet,
		level: professionLevel(u, job.id),
		featured: featured === job.id,
		notices,
	};
}

function crime(world, ctx) {
	const u = userOf(world, ctx.userId);
	const g = guildOf(world, ctx.guildId);
	const cd = ready(u, "crime", ctx.now);
	if (!cd.ok) return cd;
	const roll = rollOf(ctx.roll);
	const dangerRoll = rollOf(ctx.dangerRoll == null ? rollOf() : ctx.dangerRoll);
	const perk = perkOn(u, "crime");
	const success = roll > 0.35;
	let pay = 0;
	let fine = 0;
	if (success) {
		pay = 30 + Math.floor(roll * 40);
		if (perk) pay += 8;
		addWallet(u, pay, true);
		setCd(u, "crime", ctx.now, 15 * 60 * 1000);
	} else {
		const rate = perk ? 0.05 : 0.1;
		fine = u.wallet ? Math.max(1, Math.floor(u.wallet * rate)) : 0;
		if (world.server) fine = Math.min(fine, perk ? cat.FINE_CAP / 2 : cat.FINE_CAP);
		u.wallet = Math.max(0, u.wallet - fine);
		setCd(u, "crime", ctx.now, 25 * 60 * 1000);
	}
	bump(u, "crime", 1, ctx.now);
	u.professionXp.rascal = (u.professionXp.rascal || 0) + (u.profession === "rascal" ? 6 : 0);
	const notices = grantXp(u, g, 6);
	const died = applyDeath(u, 0.12, dangerRoll, world.server);
	return {
		ok: true,
		action: died.died ? "death" : success ? "success" : "fail",
		pay: died.died ? 0 : pay,
		fine: died.died ? died.lost : fine,
		lost: died.lost,
		died: died.died,
		wallet: u.wallet,
		bank: u.bank,
		perk,
		notices,
	};
}

function applyDeath(user, chance, dangerRoll, server) {
	if (dangerRoll >= chance) return { died: false, lost: 0 };
	// A server balance is never wiped out by one bad roll.
	const lost = server
		? (user.wallet ? Math.min(cat.DEATH_CAP, Math.max(1, Math.floor(user.wallet * cat.DEATH_RATE))) : 0)
		: user.wallet;
	user.wallet -= lost;
	user.deaths += 1;
	user.lastDeathLoss = lost;
	return { died: true, lost };
}

function gather(world, ctx, kind) {
	const u = userOf(world, ctx.userId);
	const g = guildOf(world, ctx.guildId);
	const zones = cat.ZONES[kind] || [];
	const q = ctx.args[0];
	if (!q) {
		return {
			ok: true,
			action: "list",
			kind,
			zones: zones.map((z) => ({
				...z,
				locked: u.level < z.minLevel,
			})),
			level: u.level,
		};
	}
	const zone = cat.findZone(zones, q);
	if (!zone) return { ok: false, error: "bad_zone" };
	if (u.level < zone.minLevel) return { ok: false, error: "level", need: zone.minLevel, have: u.level };
	const cd = ready(u, kind, ctx.now);
	if (!cd.ok) return cd;
	const tool = pickTool(u, zone.toolType, zone.minTier);
	if (zone.toolType && (!tool || tool.none)) return { ok: false, error: "no_tool", toolType: zone.toolType };
	const worn = wearTool(u, tool);
	setCd(u, kind, ctx.now, cat.GATHER_MS);
	const notices = grantXp(u, g, zone.xp);
	bump(u, kind, 1, ctx.now);
	const job = jobForActivity(kind);
	if (job && u.profession === job.id) {
		u.professionXp[job.id] = (u.professionXp[job.id] || 0) + 5;
	}
	let danger = zone.danger;
	if (hasBuff(u, ctx.now, "luck")) danger = Math.max(0, danger - 0.05);
	const died = applyDeath(u, danger, rollOf(ctx.dangerRoll == null ? (world.server ? Math.random() : 1) : ctx.dangerRoll), world.server);
	if (died.died) {
		return {
			ok: true,
			action: "death",
			zone,
			lost: died.lost,
			bank: u.bank,
			wallet: u.wallet,
			broke: worn.broke,
			tool: worn.tool,
			notices,
		};
	}
	// Rare keepsake. No coins, no buff, no extra command access.
	const eggRoll = rollOf(ctx.easterRoll == null ? Math.random() : ctx.easterRoll);
	let easterEgg = false;
	if (eggRoll < 0.014) {
		addBag(u, "komi_carrot", 1);
		easterEgg = true;
	}
	const drop = pickWeighted(zone.loot, ctx.roll);
	const qty = (drop?.qty || 1) * (perkOn(u, kind) ? 2 : 1);
	if (drop) addBag(u, drop.id, qty);
	let pay = zone.coins;
	if (hasBuff(u, ctx.now, "sugar")) pay = Math.ceil(pay * 1.1);
	if (job && featuredJobId(world, ctx) === job.id && u.profession === job.id) {
		pay = Math.ceil(pay * 1.25);
	}
	addWallet(u, pay, true);
	if (kind === "season") u.seasonPoints += 5;
	return {
		ok: true,
		action: "gather",
		zone,
		loot: drop ? { id: drop.id, name: cat.ITEMS[drop.id]?.name || drop.id, qty } : null,
		pay,
		wallet: u.wallet,
		broke: worn.broke,
		tool: worn.tool,
		seasonPoints: u.seasonPoints,
		easterEgg,
		notices,
	};
}

function mine(world, ctx) {
	return gather(world, ctx, "mine");
}
function fish(world, ctx) {
	return gather(world, ctx, "fish");
}
function explore(world, ctx) {
	return gather(world, ctx, "explore");
}
function adventure(world, ctx) {
	return gather(world, ctx, "adventure");
}
function chop(world, ctx) {
	return gather(world, ctx, "chop");
}

function repair(world, ctx) {
	const u = userOf(world, ctx.userId);
	const item = cat.findItem(ctx.args[0] || Object.keys(u.tools)[0]);
	if (!item || item.type !== "tool") {
		const held = Object.keys(u.tools);
		if (!ctx.args[0] && !held.length) return { ok: false, error: "no_tool" };
		return { ok: false, error: "not_found" };
	}
	const cur = u.tools[item.id];
	if (cur == null) return { ok: false, error: "no_tool", item };
	if (cur >= item.durability) return { ok: false, error: "fine", item };
	if ((u.bag.repair_kit || 0) > 0) {
		takeBag(u, "repair_kit", 1);
		u.tools[item.id] = item.durability;
		return { ok: true, action: "kit", item, durability: item.durability };
	}
	const cost = (item.durability - cur) * 2;
	if (!charge(u, cost)) return { ok: false, error: "broke", cost, item };
	u.tools[item.id] = item.durability;
	return { ok: true, action: "carrots", item, cost, durability: item.durability, wallet: u.wallet };
}

function forge(world, ctx) {
	const sub = (ctx.args[0] || "list").toLowerCase();
	if (sub === "list") {
		return {
			ok: true,
			action: "list",
			recipes: cat.RECIPES.map((r) => ({
				...r,
				outputName: cat.ITEMS[r.output].name,
			})),
		};
	}
	const id = String(ctx.args[1] || ctx.args[0] || "").toLowerCase();
	const recipe = cat.RECIPES.find((r) => r.id === id || r.output === id);
	if (!recipe) return { ok: false, error: "not_found" };
	const u = userOf(world, ctx.userId);
	for (const [itemId, qty] of Object.entries(recipe.inputs)) {
		if ((u.bag[itemId] || 0) < qty) {
			return { ok: false, error: "no_item", item: cat.ITEMS[itemId], need: qty, have: u.bag[itemId] || 0 };
		}
	}
	for (const [itemId, qty] of Object.entries(recipe.inputs)) takeBag(u, itemId, qty);
	addBag(u, recipe.output, recipe.qty);
	return { ok: true, action: "mix", recipe, item: cat.ITEMS[recipe.output] };
}

function buffs(world, ctx) {
	const u = userOf(world, ctx.userId);
	return { ok: true, action: "list", buffs: activeBuffs(u, ctx.now) };
}

function cooldowns(world, ctx) {
	const u = userOf(world, ctx.userId);
	const rows = Object.entries(u.cooldowns)
		.filter(([, until]) => until > ctx.now)
		.map(([key, until]) => ({ key, until }));
	return { ok: true, action: "list", rows };
}

function quests(world, ctx) {
	const u = userOf(world, ctx.userId);
	ensureQuests(u, ctx.now);
	const sub = (ctx.args[0] || "list").toLowerCase();
	const board = [...u.quests.daily, ...u.quests.weekly].map((q) => ({
		...q,
		progress: u.quests.progress[q.id] || 0,
		claimed: u.quests.claimed.includes(q.id),
	}));
	if (sub !== "claim") return { ok: true, action: "list", board };
	const id = ctx.args[1];
	const quest = board.find((q) => q.id === id);
	if (!quest) return { ok: false, error: "not_found" };
	if (quest.claimed) return { ok: false, error: "used_code" };
	if (quest.progress < quest.need) return { ok: false, error: "short", have: quest.progress, need: quest.need };
	u.quests.claimed.push(quest.id);
	const pay = quest.id.startsWith("w-") ? 80 : 25;
	addWallet(u, pay, true);
	return { ok: true, action: "claim", quest, pay, wallet: u.wallet };
}

function weekly(world, ctx) {
	const u = userOf(world, ctx.userId);
	const key = weekKey(ctx.now);
	if (u.weeklyClaimed === key) return { ok: false, error: "used_code", key };
	u.weeklyClaimed = key;
	addWallet(u, cat.WEEKLY_CARROTS, true);
	u.fluff += cat.WEEKLY_FLUFF;
	return { ok: true, action: "claim", carrots: cat.WEEKLY_CARROTS, fluff: u.fluff, wallet: u.wallet, key };
}

function normCode(raw) {
	return String(raw || "")
		.trim()
		.toUpperCase()
		.replace(/[^A-Z0-9]/g, "");
}

function claimcode(world, ctx) {
	const sub = (ctx.args[0] || "").toLowerCase();
	if (sub === "create") {
		const denied = requireManage(ctx);
		if (denied) return denied;
		const code = normCode(ctx.args[1]);
		const carrots = Number(ctx.args[2]);
		if (!code || code.length < 3 || !Number.isInteger(carrots) || carrots <= 0 || carrots > cat.WALLET_CAP) return { ok: false, error: "bad_amount" };
		const maxUses = Number(ctx.args[3] || 1);
		if (!Number.isInteger(maxUses) || maxUses <= 0 || maxUses > cat.WALLET_CAP) return { ok: false, error: "bad_amount" };
		if (world.codes[code] || world.server?.takenCodes.has(code)) return { ok: false, error: "taken" };
		world.codes[code] = { code, carrots, uses: 0, maxUses, createdBy: ctx.userId };
		return { ok: true, action: "create", code, carrots, maxUses };
	}
	const code = normCode(ctx.args[0]);
	if (!code) return { ok: false, error: "usage" };
	const row = world.codes[code];
	if (!row) return { ok: false, error: "not_found" };
	const stamp = `${code}:${ctx.userId}`;
	if (world.claims[stamp]) return { ok: false, error: "used_code" };
	if (row.uses >= row.maxUses) return { ok: false, error: "empty" };
	row.uses += 1;
	world.claims[stamp] = ctx.now;
	const u = userOf(world, ctx.userId);
	addWallet(u, row.carrots, true);
	return { ok: true, action: "claim", code, carrots: row.carrots, wallet: u.wallet };
}

function gift(world, ctx) {
	const target = ctx.mentionIds?.[0];
	if (!target) return { ok: false, error: "usage" };
	if (target === ctx.userId) return { ok: false, error: "self" };
	const u = userOf(world, ctx.userId);
	const other = userOf(world, target);
	const item = cat.findItem(ctx.args[0]);
	if (item) {
		const parsed = parseAmount(ctx.args[1] || "1", u.bag[item.id] || 0);
		if (parsed.error) return { ok: false, error: parsed.error };
		if (!takeBag(u, item.id, parsed.amount)) return { ok: false, error: "no_item", item };
		addBag(other, item.id, parsed.amount);
		bump(u, "gift", 1, ctx.now);
		return { ok: true, action: "item", item, qty: parsed.amount, target };
	}
	const parsed = parseAmount(ctx.args[0], u.wallet);
	if (parsed.error) return { ok: false, error: parsed.error };
	if (parsed.amount <= 0 || !charge(u, parsed.amount)) return { ok: false, error: "broke" };
	// Server transfer tax applies here just like c.pay.
	const tax = world.server?.taxRate > 0 ? Math.floor((parsed.amount * world.server.taxRate) / 100) : 0;
	addWallet(other, parsed.amount - tax, false);
	bump(u, "gift", 1, ctx.now);
	return { ok: true, action: "carrots", amount: parsed.amount - tax, tax, target, wallet: u.wallet };
}

function stall(world, ctx) {
	const u = userOf(world, ctx.userId);
	const sub = (ctx.args[0] || "search").toLowerCase();
	if (sub === "expand") {
		if (u.stallSlots >= cat.STALL_MAX) return { ok: false, error: "full", max: cat.STALL_MAX };
		const cost = 200 * u.stallSlots;
		if (!charge(u, cost)) return { ok: false, error: "broke", cost };
		u.stallSlots += 1;
		return { ok: true, action: "expand", slots: u.stallSlots, cost, wallet: u.wallet };
	}
	if (sub === "list" || sub === "sell") {
		const item = cat.findItem(ctx.args[1]);
		if (!item) return { ok: false, error: "not_found" };
		const qty = parseAmount(ctx.args[2] || "1", u.bag[item.id] || 0);
		const price = parseAmount(ctx.args[3], 0);
		if (qty.error || price.error || !qty.amount || !price.amount) return { ok: false, error: "bad_amount" };
		const mine = world.market.filter((row) => row.sellerId === ctx.userId);
		if (mine.length >= u.stallSlots) return { ok: false, error: "full", slots: u.stallSlots };
		if (!takeBag(u, item.id, qty.amount)) return { ok: false, error: "no_item", item };
		const row = {
			id: nextId(world, "m"),
			sellerId: ctx.userId,
			itemId: item.id,
			quantity: qty.amount,
			price: price.amount,
		};
		world.market.push(row);
		return { ok: true, action: "list", row, item };
	}
	if (sub === "buy") {
		const row = world.market.find((r) => r.id === ctx.args[1]);
		if (!row) return { ok: false, error: "not_found" };
		if (row.sellerId === ctx.userId) return { ok: false, error: "self" };
		if (!charge(u, row.price)) return { ok: false, error: "broke", cost: row.price };
		addWallet(userOf(world, row.sellerId), row.price, true);
		addBag(u, row.itemId, row.quantity);
		world.market = world.market.filter((r) => r.id !== row.id);
		return { ok: true, action: "buy", row, item: cat.ITEMS[row.itemId], wallet: u.wallet };
	}
	const q = (ctx.args[0] === "search" ? ctx.args.slice(1) : ctx.args).join(" ").toLowerCase();
	const rows = world.market.filter((row) => {
		const item = cat.ITEMS[row.itemId];
		if (!q) return true;
		return row.id === q || item?.name.toLowerCase().includes(q) || row.itemId.includes(q);
	});
	return { ok: true, action: "search", rows, slots: u.stallSlots, used: world.market.filter((r) => r.sellerId === ctx.userId).length };
}

function settleAuctions(world, now) {
	const done = [];
	const keep = [];
	for (const row of world.auctions) {
		if (row.endsAt > now) {
			keep.push(row);
			continue;
		}
		if (row.bidderId) {
			addBag(userOf(world, row.bidderId), row.itemId, row.quantity);
			addWallet(userOf(world, row.sellerId), row.bid, true);
		} else {
			addBag(userOf(world, row.sellerId), row.itemId, row.quantity);
		}
		done.push(row);
	}
	world.auctions = keep;
	return done;
}

function auction(world, ctx) {
	const settled = settleAuctions(world, ctx.now);
	const u = userOf(world, ctx.userId);
	const sub = (ctx.args[0] || "search").toLowerCase();
	if (sub === "list" || sub === "sell") {
		const item = cat.findItem(ctx.args[1]);
		if (!item) return { ok: false, error: "not_found" };
		const qty = parseAmount(ctx.args[2] || "1", u.bag[item.id] || 0);
		const bid = parseAmount(ctx.args[3], 0);
		if (qty.error || bid.error || !qty.amount || !bid.amount) return { ok: false, error: "bad_amount" };
		if (!takeBag(u, item.id, qty.amount)) return { ok: false, error: "no_item", item };
		const row = {
			id: nextId(world, "a"),
			sellerId: ctx.userId,
			itemId: item.id,
			quantity: qty.amount,
			bid: bid.amount,
			bidderId: null,
			endsAt: ctx.now + 60 * 60 * 1000,
		};
		world.auctions.push(row);
		return { ok: true, action: "list", row, item, settled };
	}
	if (sub === "bid") {
		const row = world.auctions.find((r) => r.id === ctx.args[1]);
		if (!row) return { ok: false, error: "not_found" };
		if (row.sellerId === ctx.userId) return { ok: false, error: "self" };
		const amount = parseAmount(ctx.args[2], 0);
		if (amount.error) return { ok: false, error: "bad_amount" };
		if (amount.amount <= row.bid) return { ok: false, error: "low_bid", bid: row.bid };
		if (!charge(u, amount.amount)) return { ok: false, error: "broke", cost: amount.amount };
		if (row.bidderId) addWallet(userOf(world, row.bidderId), row.bid, false);
		row.bidderId = ctx.userId;
		row.bid = amount.amount;
		return { ok: true, action: "bid", row, item: cat.ITEMS[row.itemId], wallet: u.wallet };
	}
	const q = (ctx.args[0] === "search" ? ctx.args.slice(1) : ctx.args).join(" ").toLowerCase();
	const rows = world.auctions.filter((row) => {
		const item = cat.ITEMS[row.itemId];
		if (!q) return true;
		return row.id === q || item?.name.toLowerCase().includes(q) || row.itemId.includes(q);
	});
	return { ok: true, action: "search", rows, settled };
}

function drawLottery(world, key) {
	const lot = world.lottery[key];
	if (!lot || lot.drawn) return lot;
	lot.drawn = true;
	const entries = Object.entries(lot.tickets).filter(([, n]) => n > 0).map(([id, weight]) => ({ id, weight }));
	if (!entries.length) return lot;
	const winner = pickWeighted(entries, (hash(key) % 10000) / 10000);
	lot.winnerId = winner.id;
	addWallet(userOf(world, winner.id), lot.pot, true);
	return lot;
}

function ensureLottery(world, now) {
	const key = hourKey(now);
	for (const k of Object.keys(world.lottery)) {
		if (k < key) drawLottery(world, k);
	}
	if (!world.lottery[key]) {
		world.lottery[key] = { hourKey: key, pot: 0, tickets: {}, drawn: false, winnerId: null };
	}
	return world.lottery[key];
}

function lottery(world, ctx) {
	const current = ensureLottery(world, ctx.now);
	const sub = (ctx.args[0] || "info").toLowerCase();
	if (sub !== "buy") {
		const last = Object.values(world.lottery).filter((lot) => lot.drawn && lot.winnerId).sort((x, y) => y.hourKey.localeCompare(x.hourKey))[0] || null;
		return { ok: true, action: "info", lot: current, price: cat.TICKET_PRICE, hour: hourKey(ctx.now), last };
	}
	const u = userOf(world, ctx.userId);
	const parsed = parseAmount(ctx.args[1] || "1", 10);
	if (parsed.error) return { ok: false, error: parsed.error };
	const have = current.tickets[ctx.userId] || 0;
	const qty = Math.min(parsed.amount, 10 - have);
	if (qty <= 0) return { ok: false, error: "full", max: 10 };
	const cost = qty * cat.TICKET_PRICE;
	if (!charge(u, cost)) return { ok: false, error: "broke", cost };
	current.tickets[ctx.userId] = have + qty;
	current.pot += cost;
	return { ok: true, action: "buy", qty, cost, pot: current.pot, tickets: current.tickets[ctx.userId], wallet: u.wallet };
}

function animalrace(world, ctx) {
	if (!ctx.args[0]) return { ok: true, action: "list", animals: cat.ANIMALS };
	const animal = cat.ANIMALS.find((a) => a.id === String(ctx.args[0] || "").toLowerCase());
	const parsed = parseAmount(ctx.args[1], 0);
	if (!animal || parsed.error) return { ok: false, error: "usage" };
	if (parsed.amount < cat.RACE_MIN || parsed.amount > cat.RACE_MAX) {
		return { ok: false, error: "bad_amount", min: cat.RACE_MIN, max: cat.RACE_MAX };
	}
	const u = userOf(world, ctx.userId);
	if (!charge(u, parsed.amount)) return { ok: false, error: "broke", cost: parsed.amount };
	const winner = pickWeighted(cat.ANIMALS, ctx.roll);
	const won = winner.id === animal.id;
	let payout = 0;
	if (won) payout = addWallet(u, parsed.amount * animal.odds, true);
	return { ok: true, action: won ? "win" : "lose", animal, winner, amount: parsed.amount, payout, wallet: u.wallet };
}

function scratchcard(world, ctx) {
	const u = userOf(world, ctx.userId);
	const cd = ready(u, "scratch", ctx.now);
	if (!cd.ok) return cd;
	if (!charge(u, cat.SCRATCH_COST)) return { ok: false, error: "broke", cost: cat.SCRATCH_COST };
	setCd(u, "scratch", ctx.now, 30 * 1000);
	const roll = rollOf(ctx.roll);
	const luck = u.pet ? 0.45 : 0.25;
	let grid;
	let prize = 0;
	if (roll < luck) {
		grid = ["🥕", "🥕", "🥕"];
		prize = 100;
	} else if (roll < luck + 0.3) {
		grid = ["🥕", "🥕", "🌷"];
		prize = 30;
	} else {
		grid = ["🥕", "🌷", "🌙"];
	}
	if (prize) addWallet(u, prize, true);
	return { ok: true, action: "scratch", grid, prize, pet: u.pet, wallet: u.wallet };
}

function bannerpull(world, ctx) {
	const u = userOf(world, ctx.userId);
	const sub = (ctx.args[0] || "list").toLowerCase();
	if (sub === "list") return { ok: true, action: "list", banners: cat.BANNERS, fluff: u.fluff };
	const banner = cat.BANNERS.find((b) => b.id === sub) || cat.BANNERS[0];
	if (!cat.BANNERS.find((b) => b.id === sub) && sub !== "pull") {
		return { ok: false, error: "not_found" };
	}
	const count = Math.min(10, Math.max(1, Math.floor(Number(ctx.args[1] || 1)) || 1));
	const cost = banner.cost * count;
	if (u.fluff < cost) return { ok: false, error: "broke", cost, currency: "fluff" };
	u.fluff -= cost;
	const pulls = [];
	const rolls = Array.isArray(ctx.rolls) ? ctx.rolls : [ctx.roll];
	for (let i = 0; i < count; i++) {
		const drop = pickWeighted(banner.pool, rolls[i]);
		addBag(u, drop.item, 1);
		pulls.push({ item: cat.ITEMS[drop.item], rarity: drop.rarity });
	}
	return { ok: true, action: "pull", banner, pulls, fluff: u.fluff, cost };
}

function vaultCount(user) {
	return Object.values(user.vault).reduce((sum, n) => sum + n, 0);
}

function requiem(world, ctx) {
	const u = userOf(world, ctx.userId);
	const cap = cat.VAULT_BASE + u.level * 2;
	const sub = (ctx.args[0] || "list").toLowerCase();
	if (sub === "list") {
		const rows = Object.entries(u.vault).map(([id, qty]) => ({ id, qty, name: cat.ITEMS[id]?.name || id }));
		return { ok: true, action: "list", rows, used: vaultCount(u), cap };
	}
	const item = cat.findItem(ctx.args[1]);
	if (!item) return { ok: false, error: "not_found" };
	if (sub === "store") {
		const parsed = parseAmount(ctx.args[2] || "1", u.bag[item.id] || 0);
		if (parsed.error) return { ok: false, error: parsed.error };
		if (vaultCount(u) + parsed.amount > cap) return { ok: false, error: "capacity", cap };
		if (!takeBag(u, item.id, parsed.amount)) return { ok: false, error: "no_item", item };
		u.vault[item.id] = (u.vault[item.id] || 0) + parsed.amount;
		return { ok: true, action: "store", item, qty: parsed.amount, used: vaultCount(u), cap };
	}
	if (sub === "take" || sub === "withdraw") {
		const parsed = parseAmount(ctx.args[2] || "1", u.vault[item.id] || 0);
		if (parsed.error) return { ok: false, error: parsed.error };
		if ((u.vault[item.id] || 0) < parsed.amount) return { ok: false, error: "no_item", item };
		u.vault[item.id] -= parsed.amount;
		if (u.vault[item.id] <= 0) delete u.vault[item.id];
		addBag(u, item.id, parsed.amount);
		return { ok: true, action: "take", item, qty: parsed.amount };
	}
	return { ok: false, error: "usage" };
}

function buySku(user, sku, shop) {
	if (!sku) return { ok: false, error: "not_found" };
	if (sku.grant === "stall" && user.stallSlots >= cat.STALL_MAX) return { ok: false, error: "full", max: cat.STALL_MAX };
	if (sku.currency === "fluff" || shop === "fluff") {
		if (user.fluff < sku.price) return { ok: false, error: "broke", cost: sku.price, currency: "fluff" };
		user.fluff -= sku.price;
	} else if (!charge(user, sku.price)) {
		return { ok: false, error: "broke", cost: sku.price, currency: "carrots" };
	}
	if (sku.grant === "bank") user.bankBonus += cat.BANK_TOKEN;
	else if (sku.grant === "stall") user.stallSlots = Math.min(cat.STALL_MAX, user.stallSlots + 1);
	else if (sku.item) addBag(user, sku.item, 1);
	return { ok: true, sku, wallet: user.wallet, fluff: user.fluff };
}

function premiumshop(world, ctx) {
	const u = userOf(world, ctx.userId);
	const sub = (ctx.args[0] || "list").toLowerCase();
	if (sub !== "buy") {
		return { ok: true, action: "list", items: cat.FLUFF_SHOP, fluff: u.fluff };
	}
	const sku = cat.FLUFF_SHOP.find((s) => s.sku === String(ctx.args[1] || "").toLowerCase());
	const result = buySku(u, sku, "fluff");
	if (!result.ok) return result;
	return { ...result, action: "buy", item: cat.ITEMS[sku.item] };
}

function econseason(world, ctx) {
	const season = cat.seasonAt(ctx.now);
	const sub = (ctx.args[0] || "info").toLowerCase();
	if (sub !== "enter") {
		const zone = cat.ZONES.season.find((z) => z.id === season.zoneId);
		return { ok: true, action: "info", season, zone };
	}
	return gather(world, { ...ctx, args: [season.zoneId] }, "season");
}

function scoreOf(user, mode) {
	if (mode === "event") return user.seasonPoints || 0;
	if (mode.startsWith("job:")) return user.professionXp[mode.slice(4)] || 0;
	return (user.wallet || 0) + (user.bank || 0);
}

function econranks(world, ctx) {
	const raw = String(ctx.args[0] || "worth").toLowerCase();
	let mode = "worth";
	if (raw === "event" || raw === "season") mode = "event";
	else if (jobById(raw)) mode = `job:${raw}`;
	else if (raw !== "worth" && raw !== "info") return { ok: false, error: "not_found" };
	const rows = Object.values(world.users)
		.filter((u) => !world.server || world.server.members.has(u.userId))
		.map((u) => ({ userId: u.userId, score: scoreOf(u, mode) }))
		.filter((row) => row.score > 0)
		.sort((a, b) => b.score - a.score || a.userId.localeCompare(b.userId));
	const rank = rows.findIndex((row) => row.userId === ctx.userId) + 1;
	return { ok: true, action: "board", mode, rows: rows.slice(0, 10), rank };
}

function econotify(world, ctx) {
	const u = userOf(world, ctx.userId);
	const sub = String(ctx.args[0] || "show").toLowerCase();
	if (sub === "on" || sub === "off") u.notifications = sub === "on";
	else if (sub !== "show") return { ok: false, error: "usage" };
	return { ok: true, action: "set", notifications: u.notifications };
}

function econlevel(world, ctx) {
	const denied = requireGuild(ctx);
	if (denied) return denied;
	const g = guildOf(world, ctx.guildId);
	const sub = String(ctx.args[0] || (ctx.channelMention ? "set" : "show")).toLowerCase();
	if (sub === "show") return { ok: true, action: "show", channelId: g.levelChannelId };
	const manage = requireManage(ctx);
	if (manage) return manage;
	if (sub === "off") {
		g.levelChannelId = null;
		return { ok: true, action: "off" };
	}
	if (!ctx.channelMention) return { ok: false, error: "usage" };
	g.levelChannelId = ctx.channelMention;
	return { ok: true, action: "set", channelId: g.levelChannelId };
}

function buffnotice(world, ctx) {
	const denied = requireGuild(ctx);
	if (denied) return denied;
	const g = guildOf(world, ctx.guildId);
	const sub = String(ctx.args[0] || (ctx.channelMention ? "set" : "show")).toLowerCase();
	if (sub === "show") return { ok: true, action: "show", channelId: g.buffChannelId, roleId: g.buffRoleId };
	const manage = requireManage(ctx);
	if (manage) return manage;
	if (sub === "off") {
		g.buffChannelId = null;
		g.buffRoleId = null;
		return { ok: true, action: "off" };
	}
	if (!ctx.channelMention) return { ok: false, error: "usage" };
	g.buffChannelId = ctx.channelMention;
	if (ctx.roleMention) g.buffRoleId = ctx.roleMention;
	return { ok: true, action: "set", channelId: g.buffChannelId, roleId: g.buffRoleId };
}

function babel(world, ctx) {
	const u = userOf(world, ctx.userId);
	syncLevel(u, guildOf(world, ctx.guildId));
	const sub = String(ctx.args[0] || "show").toLowerCase();
	if (sub === "show" || sub === "info") {
		return { ok: true, action: "show", floor: u.babelFloor, level: u.level, next: (u.babelFloor + 1) * 2 };
	}
	const denied = requireGuild(ctx) || requireManage(ctx);
	if (denied) return denied;
	const g = guildOf(world, ctx.guildId);
	if (sub === "off") {
		g.babelChannelId = null;
		return { ok: true, action: "off" };
	}
	if (sub !== "channel" || !ctx.channelMention) return { ok: false, error: "usage" };
	g.babelChannelId = ctx.channelMention;
	return { ok: true, action: "set", channelId: g.babelChannelId, floor: u.babelFloor };
}

function storageAllowed(g, ctx) {
	if (ctx.actor?.manageGuild) return true;
	return (ctx.actor?.roleIds || []).some((id) => g.storageRoleIds.includes(id));
}

function serverstash(world, ctx) {
	const denied = requireGuild(ctx);
	if (denied) return denied;
	const g = guildOf(world, ctx.guildId);
	const u = userOf(world, ctx.userId);
	const sub = (ctx.args[0] || "list").toLowerCase();
	if (sub === "list") {
		const rows = Object.entries(g.storage).map(([id, qty]) => ({ id, qty, name: cat.ITEMS[id]?.name || id }));
		return { ok: true, action: "list", rows, roles: g.storageRoleIds };
	}
	if (sub === "log") return { ok: true, action: "log", log: g.storageLog.slice(-10) };
	if (sub === "role") {
		const manage = requireManage(ctx);
		if (manage) return manage;
		const roleId = ctx.roleMention;
		if (!roleId) return { ok: false, error: "usage" };
		const op = String(ctx.args[1] || "add").toLowerCase();
		if (op === "remove" || op === "off") g.storageRoleIds = g.storageRoleIds.filter((id) => id !== roleId);
		else if (!g.storageRoleIds.includes(roleId)) g.storageRoleIds.push(roleId);
		return { ok: true, action: "role", roles: g.storageRoleIds };
	}
	const item = cat.findItem(ctx.args[1]);
	if (!item) return { ok: false, error: "not_found" };
	if (sub === "deposit") {
		const parsed = parseAmount(ctx.args[2] || "1", u.bag[item.id] || 0);
		if (parsed.error) return { ok: false, error: parsed.error };
		if (!takeBag(u, item.id, parsed.amount)) return { ok: false, error: "no_item", item };
		g.storage[item.id] = (g.storage[item.id] || 0) + parsed.amount;
		pushLog(g.storageLog, { at: ctx.now, userId: ctx.userId, op: "deposit", itemId: item.id, qty: parsed.amount });
		return { ok: true, action: "deposit", item, qty: parsed.amount };
	}
	if (sub === "take" || sub === "withdraw") {
		if (!storageAllowed(g, ctx)) return { ok: false, error: "permission" };
		const parsed = parseAmount(ctx.args[2] || "1", g.storage[item.id] || 0);
		if (parsed.error) return { ok: false, error: parsed.error };
		if ((g.storage[item.id] || 0) < parsed.amount) return { ok: false, error: "no_item", item };
		g.storage[item.id] -= parsed.amount;
		if (g.storage[item.id] <= 0) delete g.storage[item.id];
		addBag(u, item.id, parsed.amount);
		pushLog(g.storageLog, { at: ctx.now, userId: ctx.userId, op: "take", itemId: item.id, qty: parsed.amount });
		return { ok: true, action: "take", item, qty: parsed.amount };
	}
	return { ok: false, error: "usage" };
}

function pushLog(log, row) {
	log.push(row);
	if (log.length > 25) log.splice(0, log.length - 25);
}

function validPrefix(prefix) {
	if (!prefix) return false;
	if (prefix.length < 2 || prefix.length > 12) return false;
	if (/\s/.test(prefix)) return false;
	if (/^c\.?$/i.test(prefix)) return false;
	return /^[\w!?.~+-]+$/.test(prefix);
}

function shopadmin(world, ctx) {
	const denied = requireGuild(ctx);
	if (denied) return denied;
	const g = guildOf(world, ctx.guildId);
	const sub = (ctx.args[0] || "info").toLowerCase();
	if (sub === "info") {
		return {
			ok: true,
			action: "info",
			prefix: g.shopPrefix,
			bans: g.shopBans.length,
			log: g.shopLog.slice(-5),
		};
	}
	if (sub === "log") {
		const manage = requireManage(ctx);
		if (manage) return manage;
		return { ok: true, action: "log", log: g.shopLog.slice(-10) };
	}
	const manage = requireManage(ctx);
	if (manage) return manage;
	if (sub === "prefix") {
		if (String(ctx.args[1] || "").toLowerCase() === "off") {
			g.shopPrefix = null;
			return { ok: true, action: "prefix", prefix: null };
		}
		const prefix = ctx.args[1];
		if (!validPrefix(prefix)) return { ok: false, error: "bad_amount" };
		g.shopPrefix = prefix;
		return { ok: true, action: "prefix", prefix };
	}
	if (sub === "ban" || sub === "unban") {
		const target = ctx.mentionIds?.[0];
		if (!target) return { ok: false, error: "usage" };
		if (sub === "ban" && !g.shopBans.includes(target)) g.shopBans.push(target);
		if (sub === "unban") g.shopBans = g.shopBans.filter((id) => id !== target);
		pushLog(g.shopLog, { at: ctx.now, userId: ctx.userId, op: sub, target });
		return { ok: true, action: sub, target, banned: g.shopBans.includes(target) };
	}
	if (sub === "member") {
		const target = ctx.mentionIds?.[0] || ctx.userId;
		return { ok: true, action: "member", target, banned: g.shopBans.includes(target) };
	}
	if (sub === "give" || sub === "take") {
		const target = ctx.mentionIds?.[0];
		const amount = parseAmount(ctx.args[1], 0);
		if (!target || amount.error) return { ok: false, error: "usage" };
		pushLog(g.shopLog, { at: ctx.now, userId: ctx.userId, op: sub, target, amount: amount.amount });
		return {
			ok: true,
			action: sub,
			serverCoin: { op: sub, userId: target, amount: amount.amount },
			amount: amount.amount,
			target,
		};
	}
	return { ok: false, error: "usage" };
}

function isShopBanned(world, guildId, userId) {
	const g = world.guilds[guildId];
	if (!g) return false;
	return g.shopBans.includes(userId);
}

function parseShopPrefix(content, prefix) {
	if (!prefix || !content) return null;
	const lead = `${prefix} `;
	if (!content.toLowerCase().startsWith(lead.toLowerCase())) return null;
	const rest = content.slice(prefix.length).trim();
	if (!rest) return { sub: "list", args: [] };
	const parts = rest.split(/\s+/);
	return { sub: parts[0].toLowerCase(), args: parts.slice(1) };
}

function privateroom(world, ctx) {
	const denied = requireGuild(ctx);
	if (denied) return denied;
	const sub = (ctx.args[0] || "quote").toLowerCase();
	if (sub === "list") {
		const rows = world.rooms.filter((r) => r.guildId === ctx.guildId && !r.closed && r.expiresAt > ctx.now);
		return { ok: true, action: "list", rows };
	}
	if (!ctx.args[0]) return { ok: false, error: "usage" };
	const hours = Number(ctx.args[0]);
	if (!Number.isInteger(hours) || hours < 1 || hours > 24) return { ok: false, error: "bad_amount" };
	const name = ctx.args.slice(1).join(" ").trim().slice(0, 80) || "Private room";
	return {
		ok: true,
		action: "quote",
		hours,
		name,
		cost: hours * cat.ROOM_PER_HOUR,
		expiresAt: ctx.now + hours * 60 * 60 * 1000,
	};
}

function recordRoom(world, row) {
	world.rooms.push(row);
	return { ok: true, action: "open", room: row };
}

function sweepRooms(world, now) {
	const due = [];
	for (const room of world.rooms) {
		if (!room.closed && room.expiresAt <= now) {
			room.closed = true;
			due.push(room);
		}
	}
	return due;
}

function globaleco(world, ctx) {
	const u = userOf(world, ctx.userId);
	syncLevel(u, null);
	return {
		ok: true,
		action: "info",
		wallet: u.wallet,
		bank: u.bank,
		cap: bankCap(u),
		fluff: u.fluff,
		level: u.level,
		xp: u.xp,
		pet: u.pet,
		profession: u.profession,
	};
}

function globalshop(world, ctx) {
	const u = userOf(world, ctx.userId);
	const sub = (ctx.args[0] || "list").toLowerCase();
	if (sub !== "buy") return { ok: true, action: "list", items: cat.GLOBAL_SHOP, wallet: u.wallet };
	const sku = cat.GLOBAL_SHOP.find((s) => s.sku === String(ctx.args[1] || "").toLowerCase());
	const result = buySku(u, sku, "carrots");
	if (!result.ok) return result;
	return { ...result, action: "buy", name: sku.name || cat.ITEMS[sku.item]?.name };
}

function aistyle(world, ctx) {
	const u = userOf(world, ctx.userId);
	const personality = String(ctx.args[0] || "").toLowerCase();
	const style = String(ctx.args[1] || "").toLowerCase();
	if (!personality) {
		return { ok: true, action: "show", personality: u.personality, replyStyle: u.replyStyle, choices: cat.PERSONALITIES, styles: cat.STYLES };
	}
	if (!cat.PERSONALITIES[personality] || (style && !cat.STYLES[style])) return { ok: false, error: "not_found" };
	u.personality = personality;
	if (style) u.replyStyle = style;
	return { ok: true, action: "set", personality, replyStyle: u.replyStyle || "short" };
}

function mentionbot(world, ctx) {
	const denied = requireGuild(ctx);
	if (denied) return denied;
	const g = guildOf(world, ctx.guildId);
	const sub = String(ctx.args[0] || "show").toLowerCase();
	if (sub === "show") return { ok: true, action: "show", on: g.chatbotOn, persona: g.chatbotPersona };
	const manage = requireManage(ctx);
	if (manage) return manage;
	if (sub === "on" || sub === "off") {
		g.chatbotOn = sub === "on";
		return { ok: true, action: "toggle", on: g.chatbotOn };
	}
	if (sub === "persona") {
		g.chatbotPersona = ctx.args.slice(1).join(" ").replace(/[^\S\n]+/g, " ").trim().slice(0, 400);
		g.chatbotOn = true;
		return { ok: true, action: "persona", persona: g.chatbotPersona };
	}
	return { ok: false, error: "usage" };
}

function aithread(world, ctx) {
	const u = userOf(world, ctx.userId);
	const sub = String(ctx.args[0] || "show").toLowerCase();
	if (sub === "show") {
		const rows = world.sessions.filter((s) => s.userId === ctx.userId && !s.closed);
		return { ok: true, action: "show", rows };
	}
	if (sub === "end") {
		for (const s of world.sessions) {
			if (s.userId === ctx.userId && !s.closed) s.closed = true;
		}
		return { ok: true, action: "end" };
	}
	if (sub === "open") {
		const title = ctx.args.slice(1).join(" ").trim().slice(0, 80) || "Bunny chat";
		const session = {
			id: nextId(world, "s"),
			userId: ctx.userId,
			guildId: ctx.guildId || null,
			channelId: null,
			kind: "thread",
			title,
			messages: [],
			closed: false,
		};
		world.sessions.push(session);
		return { ok: true, action: "open", session, title };
	}
	if (sub !== "say" && sub !== "dm") return { ok: false, error: "usage" };
	const kind = sub === "dm" ? "dm" : "say";
	const text = ctx.args.slice(1).join(" ").trim();
	if (!text) return { ok: false, error: "usage" };
	let session = world.sessions.find((s) => s.userId === ctx.userId && !s.closed && (kind === "dm" ? s.kind === "dm" : s.channelId === ctx.channelId || s.kind === "thread"));
	if (kind === "dm") {
		session = world.sessions.find((s) => s.userId === ctx.userId && !s.closed && s.kind === "dm");
		if (!session) {
			session = {
				id: nextId(world, "s"),
				userId: ctx.userId,
				guildId: null,
				channelId: null,
				kind: "dm",
				title: "DM chat",
				messages: [],
				closed: false,
			};
			world.sessions.push(session);
		}
	}
	if (!session) return { ok: false, error: "not_found" };
	const spent = require("./ai").spendCredit(u, ctx.now);
	if (!spent.ok) return spent;
	const { appendMessage, buildSystem } = require("./ai");
	appendMessage(session, "user", text);
	return {
		ok: true,
		action: "say",
		session,
		aiCall: {
			system: buildSystem(u, "This is a private chat. Keep it SFW."),
			user: text,
			history: session.messages.slice(0, -1),
			sessionId: session.id,
		},
	};
}

function bindSession(world, sessionId, channelId) {
	const session = world.sessions.find((s) => s.id === sessionId);
	if (session) session.channelId = channelId;
	return session;
}

function describeimg(world, ctx) {
	const kind = require("./ai").mediaKind(ctx.files || []);
	if (kind === "video") return { ok: false, error: "video" };
	if (kind === "empty") return { ok: false, error: "usage" };
	const u = userOf(world, ctx.userId);
	const spent = require("./ai").spendCredit(u, ctx.now);
	if (!spent.ok) return spent;
	return {
		ok: true,
		action: "describe",
		aiCall: {
			system: require("./ai").buildSystem(u, "Describe the attached image clearly for a Discord chat. SFW only."),
			user: ctx.args.join(" ").trim() || "Describe this image.",
			images: (ctx.images || []).map((img) => img.data),
		},
		credits: spent.credits,
	};
}

function chatsum(world, ctx) {
	const u = userOf(world, ctx.userId);
	const history = ctx.history || [];
	if (!history.length) return { ok: false, error: "empty" };
	const spent = require("./ai").spendCredit(u, ctx.now);
	if (!spent.ok) return spent;
	const ai = require("./ai");
	return {
		ok: true,
		action: "sum",
		aiCall: {
			system: ai.buildSystem(u, "Summarise this Discord chat. Name who said what only when it matters. Skip bots. SFW."),
			user: ai.summarisePrompt(history),
		},
		credits: spent.credits,
	};
}

function aipersona(world, ctx) {
	const denied = requireGuild(ctx);
	if (denied) return denied;
	const g = guildOf(world, ctx.guildId);
	const sub = (ctx.args[0] || "list").toLowerCase();
	if (sub === "list") return { ok: true, action: "list", personas: g.personas };
	const manage = requireManage(ctx);
	if (manage) return manage;
	if (sub === "remove") {
		const name = ctx.args.slice(1).join(" ").trim().toLowerCase();
		g.personas = g.personas.filter((p) => p.name.toLowerCase() !== name);
		return { ok: true, action: "remove", personas: g.personas };
	}
	if (sub !== "add") return { ok: false, error: "usage" };
	if (!ctx.channelMention) return { ok: false, error: "usage" };
	if (g.personas.length >= 3) return { ok: false, error: "full", max: 3 };
	const name = String(ctx.args[1] || "").replace(/[^\w\s'-]/g, "").trim().slice(0, 24);
	const personality = ctx.args.slice(2).join(" ").trim().slice(0, 300);
	if (name.length < 2 || !personality) return { ok: false, error: "bad_amount" };
	const persona = {
		id: nextId(world, "p"),
		channelId: ctx.channelMention,
		name,
		personality,
		welcome: true,
	};
	g.personas.push(persona);
	return { ok: true, action: "add", persona };
}

function aicredits(world, ctx) {
	const u = userOf(world, ctx.userId);
	require("./ai").refillCredits(u, ctx.now);
	return { ok: true, action: "show", credits: u.aiCredits, used: u.aiUsed, day: u.aiDay };
}

function prepareAiReply(world, userId, text) {
	const u = userOf(world, userId);
	const spent = require("./ai").spendCredit(u, world.now || Date.now());
	if (!spent.ok) return spent;
	return { ok: true, user: u, credits: spent.credits };
}

const ACTIONS = {
	bank,
	death,
	iteminfo,
	pouch,
	jobs,
	crime,
	mine,
	fish,
	explore,
	adventure,
	chop,
	repair,
	forge,
	buffs,
	cooldowns,
	quests,
	weekly,
	claimcode,
	gift,
	stall,
	auction,
	lottery,
	animalrace,
	scratchcard,
	bannerpull,
	requiem,
	premiumshop,
	econseason,
	econranks,
	econotify,
	econlevel,
	buffnotice,
	babel,
	serverstash,
	shopadmin,
	privateroom,
	globaleco,
	globalshop,
	aistyle,
	mentionbot,
	aithread,
	describeimg,
	chatsum,
	aipersona,
	aicredits,
};

function dispatch(name, ctx) {
	const fn = ACTIONS[name];
	if (!fn) return { ok: false, error: "usage" };
	if (ctx?.userId) userOf(ctx.world, ctx.userId)._now = ctx.now || 0;
	return fn(ctx.world, ctx);
}

module.exports = {
	createWorld,
	blankUser,
	blankGuild,
	userOf,
	guildOf,
	dispatch,
	bankCap,
	levelFor,
	dayKey,
	weekKey,
	hourKey,
	featuredJobId,
	patternFor,
	isShopBanned,
	parseShopPrefix,
	validPrefix,
	recordRoom,
	sweepRooms,
	expireBuffRoles,
	bindSession,
	settleAuctions,
	ensureLottery,
	drawLottery,
	prepareAiReply,
	ACTIONS,
	bank,
	death,
	iteminfo,
	pouch,
	jobs,
	crime,
	mine,
	fish,
	explore,
	adventure,
	chop,
	repair,
	forge,
	buffs,
	cooldowns,
	quests,
	weekly,
	claimcode,
	gift,
	stall,
	auction,
	lottery,
	animalrace,
	scratchcard,
	bannerpull,
	requiem,
	premiumshop,
	econseason,
	econranks,
	econotify,
	econlevel,
	buffnotice,
	babel,
	serverstash,
	shopadmin,
	privateroom,
	globaleco,
	globalshop,
	aistyle,
	mentionbot,
	aithread,
	describeimg,
	chatsum,
	aipersona,
	aicredits,
};
