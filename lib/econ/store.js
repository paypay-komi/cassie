/**
 * Prisma persistence for the burrow economy world.
 * Items and progress are cross-server. Money lives on each server's
 * GuildEconomyUser rows and is overlaid onto the world by mutateServer().
 * Loaded lazily so requiring this file does not open a connection.
 */

const { createWorld, userOf, bankCap, settleAuctions, drawLottery, hourKey } = require("./logic");

const MAX_BALANCE = 2_147_483_647;
// Arbitrary key for the Postgres advisory lock that serializes ledger writes.
const LEDGER_LOCK = 72_041_993;

function db() {
	return require("../../prisma/client");
}

function asObj(value, fallback) {
	if (value && typeof value === "object") return value;
	return fallback;
}

function userFromRow(row) {
	return {
		userId: row.userId,
		wallet: row.wallet,
		bank: row.bank,
		bankBonus: row.bankBonus,
		xp: row.xp,
		level: row.level,
		fluff: row.fluff,
		pet: row.pet,
		cosmetic: row.cosmetic,
		profession: row.profession,
		professionXp: asObj(row.professionXp, {}),
		bag: asObj(row.bag, {}),
		tools: asObj(row.tools, {}),
		vault: asObj(row.vault, {}),
		buffs: Array.isArray(row.buffs) ? row.buffs : [],
		cooldowns: asObj(row.cooldowns, {}),
		quests: asObj(row.quests, { day: "", week: "", daily: [], weekly: [], progress: {}, claimed: [] }),
		weeklyClaimed: row.weeklyClaimed || "",
		notifications: row.notifications,
		deaths: row.deaths,
		lastDeathLoss: row.lastDeathLoss,
		stallSlots: row.stallSlots,
		babelFloor: row.babelFloor,
		seasonPoints: row.seasonPoints,
		personality: row.personality,
		replyStyle: row.replyStyle,
		aiCredits: row.aiCredits,
		aiUsed: row.aiUsed,
		aiDay: row.aiDay || "",
		pendingShift: row.pendingShift || null,
	};
}

function userToData(user) {
	return {
		wallet: user.wallet,
		bank: user.bank,
		bankBonus: user.bankBonus || 0,
		xp: user.xp,
		level: user.level,
		fluff: user.fluff,
		pet: user.pet,
		cosmetic: user.cosmetic,
		profession: user.profession,
		professionXp: user.professionXp || {},
		bag: user.bag || {},
		tools: user.tools || {},
		vault: user.vault || {},
		buffs: user.buffs || [],
		cooldowns: user.cooldowns || {},
		quests: user.quests || {},
		weeklyClaimed: user.weeklyClaimed || "",
		notifications: user.notifications !== false,
		deaths: user.deaths || 0,
		lastDeathLoss: user.lastDeathLoss || 0,
		stallSlots: user.stallSlots,
		babelFloor: user.babelFloor || 0,
		seasonPoints: user.seasonPoints || 0,
		personality: user.personality,
		replyStyle: user.replyStyle,
		aiCredits: user.aiCredits,
		aiUsed: user.aiUsed || 0,
		aiDay: user.aiDay || "",
		pendingShift: user.pendingShift,
	};
}

function guildFromRow(row) {
	return {
		guildId: row.guildId,
		levelChannelId: row.levelChannelId,
		buffChannelId: row.buffChannelId,
		buffRoleId: row.buffRoleId,
		babelChannelId: row.babelChannelId,
		shopPrefix: row.shopPrefix,
		chatbotOn: row.chatbotOn,
		chatbotPersona: row.chatbotPersona || "",
		featuredJob: row.featuredJob,
		featuredDay: row.featuredDay || "",
		storage: asObj(row.storage, {}),
		storageRoleIds: Array.isArray(row.storageRoleIds) ? row.storageRoleIds : [],
		storageLog: Array.isArray(row.storageLog) ? row.storageLog : [],
		shopBans: Array.isArray(row.shopBans) ? row.shopBans : [],
		shopLog: Array.isArray(row.shopLog) ? row.shopLog : [],
		personas: Array.isArray(row.personas) ? row.personas : [],
	};
}

function guildToData(g) {
	return {
		levelChannelId: g.levelChannelId,
		buffChannelId: g.buffChannelId,
		buffRoleId: g.buffRoleId,
		babelChannelId: g.babelChannelId,
		shopPrefix: g.shopPrefix,
		chatbotOn: Boolean(g.chatbotOn),
		chatbotPersona: g.chatbotPersona || "",
		featuredJob: g.featuredJob,
		featuredDay: g.featuredDay || "",
		storage: g.storage || {},
		storageRoleIds: g.storageRoleIds || [],
		storageLog: g.storageLog || [],
		shopBans: g.shopBans || [],
		shopLog: g.shopLog || [],
		personas: g.personas || [],
	};
}

function noteSeq(world, id) {
	const n = Number(String(id).replace(/\D/g, ""));
	if (Number.isFinite(n) && n > world.seq) world.seq = n;
}

async function load(prisma = db()) {
	const world = createWorld(Date.now());
	const [users, guilds, market, auctions, lotteries, codes, claims, rooms, sessions] = await Promise.all([
		prisma.econGlobalUser.findMany(),
		prisma.econGuildConfig.findMany(),
		prisma.econMarketListing.findMany(),
		prisma.econAuction.findMany(),
		prisma.econLottery.findMany(),
		prisma.econPromoCode.findMany(),
		prisma.econCodeClaim.findMany(),
		prisma.econPrivateRoom.findMany(),
		prisma.econAiSession.findMany(),
	]);
	for (const row of users) world.users[row.userId] = userFromRow(row);
	for (const row of guilds) {
		world.guilds[row.guildId] = guildFromRow(row);
		for (const persona of world.guilds[row.guildId].personas) noteSeq(world, persona.id);
	}
	world.market = market.map((row) => {
		noteSeq(world, row.id);
		return { id: row.id, guildId: row.guildId || null, sellerId: row.sellerId, itemId: row.itemId, quantity: row.quantity, price: row.price };
	});
	world.auctions = auctions.map((row) => {
		noteSeq(world, row.id);
		return {
			id: row.id,
			guildId: row.guildId || null,
			sellerId: row.sellerId,
			itemId: row.itemId,
			quantity: row.quantity,
			bid: row.bid,
			bidderId: row.bidderId,
			endsAt: row.endsAt.getTime(),
		};
	});
	for (const row of lotteries) {
		world.lottery[row.hourKey] = {
			hourKey: row.hourKey,
			pot: row.pot,
			tickets: asObj(row.tickets, {}),
			drawn: row.drawn,
			winnerId: row.winnerId,
		};
	}
	for (const row of codes) {
		world.codes[row.code] = {
			code: row.code,
			guildId: row.guildId || null,
			carrots: row.carrots,
			uses: row.uses,
			maxUses: row.maxUses,
			createdBy: row.createdBy,
		};
	}
	for (const row of claims) world.claims[`${row.code}:${row.userId}`] = row.claimedAt.getTime();
	world.rooms = rooms.map((row) => {
		noteSeq(world, row.id);
		return {
			id: row.id,
			guildId: row.guildId,
			ownerId: row.ownerId,
			threadId: row.threadId,
			name: row.name,
			expiresAt: row.expiresAt.getTime(),
			closed: row.closed,
		};
	});
	world.sessions = sessions.map((row) => {
		noteSeq(world, row.id);
		return {
			id: row.id,
			userId: row.userId,
			guildId: row.guildId,
			channelId: row.channelId,
			kind: row.kind,
			title: row.title,
			messages: Array.isArray(row.messages) ? row.messages : [],
			closed: row.closed,
		};
	});
	return world;
}

function snapshot(world) {
	const users = new Map();
	for (const user of Object.values(world.users)) users.set(user.userId, JSON.stringify(userToData(user)));
	const guilds = new Map();
	for (const g of Object.values(world.guilds)) guilds.set(g.guildId, JSON.stringify(guildToData(g)));
	return { users, guilds };
}

function saveOps(prisma, world, before) {
	const userWrites = Object.values(world.users)
		.filter((user) => !before || before.users.get(user.userId) !== JSON.stringify(userToData(user)))
		.map((user) =>
			prisma.econGlobalUser.upsert({
				where: { userId: user.userId },
				create: { userId: user.userId, ...userToData(user) },
				update: userToData(user),
			}),
		);
	const guildWrites = Object.values(world.guilds)
		.filter((g) => !before || before.guilds.get(g.guildId) !== JSON.stringify(guildToData(g)))
		.map((g) =>
			prisma.econGuildConfig.upsert({
				where: { guildId: g.guildId },
				create: { guildId: g.guildId, ...guildToData(g) },
				update: guildToData(g),
			}),
		);
	// Built lazily so an interactive transaction runs them in order.
	return [
		...userWrites,
		...guildWrites,
		() => prisma.econMarketListing.deleteMany(),
		...(world.market.length
			? [() => prisma.econMarketListing.createMany({ data: world.market })]
			: []),
		() => prisma.econAuction.deleteMany(),
		...(world.auctions.length
			? [() => prisma.econAuction.createMany({
				data: world.auctions.map((row) => ({
					...row,
					endsAt: new Date(row.endsAt),
				})),
			})]
			: []),
		() => prisma.econLottery.deleteMany(),
		...(Object.keys(world.lottery).length
			? [() => prisma.econLottery.createMany({
				data: Object.values(world.lottery).map((row) => ({
					hourKey: row.hourKey,
					pot: row.pot,
					tickets: row.tickets || {},
					winnerId: row.winnerId,
					drawn: Boolean(row.drawn),
				})),
			})]
			: []),
		() => prisma.econPromoCode.deleteMany(),
		...(Object.keys(world.codes).length
			? [() => prisma.econPromoCode.createMany({ data: Object.values(world.codes) })]
			: []),
		() => prisma.econCodeClaim.deleteMany(),
		...(Object.keys(world.claims).length
			? [() => prisma.econCodeClaim.createMany({
				data: Object.entries(world.claims).map(([key, at]) => {
					const split = key.indexOf(":");
					return {
						code: key.slice(0, split),
						userId: key.slice(split + 1),
						claimedAt: new Date(at),
					};
				}),
			})]
			: []),
		() => prisma.econPrivateRoom.deleteMany(),
		...(world.rooms.length
			? [() => prisma.econPrivateRoom.createMany({
				data: world.rooms.map((row) => ({
					id: row.id,
					guildId: row.guildId,
					ownerId: row.ownerId,
					threadId: row.threadId || null,
					name: row.name,
					expiresAt: new Date(row.expiresAt),
					closed: Boolean(row.closed),
				})),
			})]
			: []),
		() => prisma.econAiSession.deleteMany(),
		...(world.sessions.length
			? [() => prisma.econAiSession.createMany({
				data: world.sessions.map((row) => ({
					id: row.id,
					userId: row.userId,
					guildId: row.guildId,
					channelId: row.channelId,
					kind: row.kind,
					title: row.title || "",
					messages: row.messages || [],
					closed: Boolean(row.closed),
				})),
			})]
			: []),
	];
}

async function save(world) {
	const prisma = db();
	await prisma.$transaction(saveOps(prisma, world).map((op) => (typeof op === "function" ? op() : op)));
}

async function saveIn(tx, world, before) {
	for (const op of saveOps(tx, world, before)) await (typeof op === "function" ? op() : op);
}

// Queue writes in this process; the advisory lock covers other shards.
let queue = Promise.resolve();
function locked(fn) {
	const run = queue.then(() => db().$transaction(async (tx) => {
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LEDGER_LOCK})`;
		return fn(tx);
	}, { maxWait: 15_000, timeout: 30_000 }));
	queue = run.catch(() => {});
	return run;
}

function mutate(fn) {
	return locked(async (tx) => {
		const world = await load(tx);
		const before = snapshot(world);
		const result = await fn(world);
		await saveIn(tx, world, before);
		return result;
	});
}

function giveBack(world, userId, itemId, qty) {
	const u = userOf(world, userId);
	u.bag[itemId] = (u.bag[itemId] || 0) + qty;
}

// Close out trades made in the old cross-server currency.
function retireLegacy(world) {
	world.market = world.market.filter((row) => {
		if (row.guildId) return true;
		giveBack(world, row.sellerId, row.itemId, row.quantity);
		return false;
	});
	world.auctions = world.auctions.filter((row) => {
		if (row.guildId) return true;
		giveBack(world, row.sellerId, row.itemId, row.quantity);
		if (row.bidderId) userOf(world, row.bidderId).wallet += row.bid;
		return false;
	});
	for (const [key, lot] of Object.entries(world.lottery)) {
		if (key.includes("|")) continue;
		if (!lot.drawn && lot.pot) {
			const total = Object.values(lot.tickets).reduce((sum, n) => sum + n, 0);
			for (const [userId, n] of Object.entries(lot.tickets)) {
				if (total) userOf(world, userId).wallet += Math.floor((lot.pot * n) / total);
			}
		}
		delete world.lottery[key];
	}
}

class LedgerConflict extends Error {}

async function writeBalance(tx, guildId, userId, delta, bankDelta, type, description) {
	await tx.guildEconomyUser.upsert({
		where: { guildId_userId: { guildId, userId } },
		create: { guildId, userId },
		update: {},
	});
	const where = { guildId, userId };
	if (delta < 0) where.balance = { gte: -delta };
	if (delta > 0) where.balance = { lte: MAX_BALANCE - delta };
	if (bankDelta < 0) where.bank = { gte: -bankDelta };
	const data = { balance: { increment: delta }, bank: { increment: bankDelta } };
	// Moving money in or out of the bank is neither earning nor spending.
	const net = delta + bankDelta;
	if (net > 0) data.totalEarned = { increment: net };
	if (net < 0) data.totalSpent = { increment: -net };
	const { count } = await tx.guildEconomyUser.updateMany({ where, data });
	if (!count) throw new LedgerConflict("Balance changed during the action");
	if (!delta) return;
	const row = await tx.guildEconomyUser.findUnique({ where: { guildId_userId: { guildId, userId } }, select: { balance: true } });
	await tx.guildEconomyTransaction.create({
		data: { guildId, userId, type, amount: delta, balanceAfter: row.balance, description },
	});
}

async function runServer(tx, { guildId, userId, name }, fn) {
	const world = await load(tx);
	const before = snapshot(world);
	retireLegacy(world);

	const config = await tx.guildEconomy.upsert({ where: { guildId }, create: { guildId }, update: {} });
	const rows = await tx.guildEconomyUser.findMany({ where: { guildId }, select: { userId: true, balance: true, bank: true } });
	const balances = new Map(rows.map((row) => [row.userId, row]));

	// Members who only use c.balance still belong on the server leaderboard.
	const visitors = new Map();
	for (const row of rows) {
		if (world.users[row.userId] || (!row.balance && !row.bank)) continue;
		const u = userOf(world, row.userId);
		visitors.set(row.userId, JSON.stringify(userToData(u)));
	}

	const legacy = new Map();
	for (const u of Object.values(world.users)) {
		legacy.set(u.userId, { wallet: u.wallet, bank: u.bank });
		const row = balances.get(u.userId);
		u.wallet = row?.balance || 0;
		u.bank = row?.bank || 0;
	}

	// Carry the caller's old cross-server savings into this server once.
	const actor = userOf(world, userId);
	const old = legacy.get(userId);
	let carried = 0;
	if (old && (old.wallet || old.bank)) {
		const toWallet = Math.min(old.wallet, MAX_BALANCE - actor.wallet);
		const toBank = Math.max(0, Math.min(old.bank, bankCap(actor) - actor.bank));
		const spill = Math.min(old.bank - toBank, MAX_BALANCE - actor.wallet - toWallet);
		actor.wallet += toWallet + spill;
		actor.bank += toBank;
		carried = toWallet + toBank + spill;
		legacy.set(userId, { wallet: 0, bank: 0 });
	}

	// Only this server's trades, lottery and codes are visible to the action.
	const otherMarket = world.market.filter((row) => row.guildId !== guildId);
	world.market = world.market.filter((row) => row.guildId === guildId);
	const otherAuctions = world.auctions.filter((row) => row.guildId !== guildId);
	world.auctions = world.auctions.filter((row) => row.guildId === guildId);
	const prefix = `${guildId}|`;
	const otherLottery = {};
	const lottery = {};
	for (const [key, lot] of Object.entries(world.lottery)) {
		if (key.startsWith(prefix)) {
			const hourKey = key.slice(prefix.length);
			lottery[hourKey] = { ...lot, hourKey };
		} else otherLottery[key] = lot;
	}
	world.lottery = lottery;
	const otherCodes = {};
	const codes = {};
	for (const [code, row] of Object.entries(world.codes)) (row.guildId === guildId ? codes : otherCodes)[code] = row;
	world.codes = codes;

	world.server = {
		guildId,
		taxRate: config.taxRate || 0,
		members: new Set([...balances.keys(), userId]),
		takenCodes: new Set(Object.keys(otherCodes)),
	};

	// Pay out finished auctions and lottery draws even if nobody opens them.
	const now = Date.now();
	if (name !== "auction") settleAuctions(world, now);
	for (const key of Object.keys(world.lottery)) if (key < hourKey(now)) drawLottery(world, key);

	const result = await fn(world);

	world.market = [...otherMarket, ...world.market.map((row) => ({ ...row, guildId }))];
	world.auctions = [...otherAuctions, ...world.auctions.map((row) => ({ ...row, guildId }))];
	const merged = { ...otherLottery };
	for (const [key, lot] of Object.entries(world.lottery)) {
		// Keep a day of finished draws, then drop them.
		if (lot.drawn && key < new Date(Date.now() - 86_400_000).toISOString().slice(0, 13)) continue;
		merged[prefix + key] = { ...lot, hourKey: prefix + key };
	}
	world.lottery = merged;
	world.codes = { ...otherCodes };
	for (const [code, row] of Object.entries(codes)) world.codes[code] = { ...row, guildId };

	const writes = [];
	for (const u of Object.values(world.users)) {
		const row = balances.get(u.userId);
		const delta = u.wallet - (row?.balance || 0);
		const bankDelta = u.bank - (row?.bank || 0);
		if (delta || bankDelta) writes.push([u.userId, delta, bankDelta]);
		const prev = legacy.get(u.userId);
		u.wallet = prev?.wallet || 0;
		u.bank = prev?.bank || 0;
		if (visitors.get(u.userId) === JSON.stringify(userToData(u))) delete world.users[u.userId];
	}
	delete world.server;

	for (const [id, delta, bankDelta] of writes) {
		await writeBalance(tx, guildId, id, delta, bankDelta, name, `c.${name}`);
	}
	await saveIn(tx, world, before);
	return { result, config, carried };
}

/**
 * Run an economy action against one server's currency.
 * Returns { result, config, carried } once the balances are saved.
 */
async function mutateServer(opts, fn) {
	for (let attempt = 0; ; attempt++) {
		try {
			return await locked((tx) => runServer(tx, opts, fn));
		} catch (err) {
			if (!(err instanceof LedgerConflict) || attempt >= 2) throw err;
		}
	}
}

module.exports = { load, save, mutate, mutateServer, userFromRow, userToData, guildFromRow, guildToData };
