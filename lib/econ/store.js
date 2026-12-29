/**
 * Prisma persistence for the global economy world.
 * Loaded lazily so requiring this file does not open a connection.
 */

const { createWorld } = require("./logic");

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

async function load() {
	const prisma = db();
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
	for (const row of guilds) world.guilds[row.guildId] = guildFromRow(row);
	world.market = market.map((row) => {
		noteSeq(world, row.id);
		return { id: row.id, sellerId: row.sellerId, itemId: row.itemId, quantity: row.quantity, price: row.price };
	});
	world.auctions = auctions.map((row) => {
		noteSeq(world, row.id);
		return {
			id: row.id,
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

async function save(world) {
	const prisma = db();
	const userWrites = Object.values(world.users).map((user) =>
		prisma.econGlobalUser.upsert({
			where: { userId: user.userId },
			create: { userId: user.userId, ...userToData(user) },
			update: userToData(user),
		}),
	);
	const guildWrites = Object.values(world.guilds).map((g) =>
		prisma.econGuildConfig.upsert({
			where: { guildId: g.guildId },
			create: { guildId: g.guildId, ...guildToData(g) },
			update: guildToData(g),
		}),
	);
	await prisma.$transaction([
		...userWrites,
		...guildWrites,
		prisma.econMarketListing.deleteMany(),
		...(world.market.length
			? [prisma.econMarketListing.createMany({ data: world.market })]
			: []),
		prisma.econAuction.deleteMany(),
		...(world.auctions.length
			? [prisma.econAuction.createMany({
				data: world.auctions.map((row) => ({
					...row,
					endsAt: new Date(row.endsAt),
				})),
			})]
			: []),
		prisma.econLottery.deleteMany(),
		...(Object.keys(world.lottery).length
			? [prisma.econLottery.createMany({
				data: Object.values(world.lottery).map((row) => ({
					hourKey: row.hourKey,
					pot: row.pot,
					tickets: row.tickets || {},
					winnerId: row.winnerId,
					drawn: Boolean(row.drawn),
				})),
			})]
			: []),
		prisma.econPromoCode.deleteMany(),
		...(Object.keys(world.codes).length
			? [prisma.econPromoCode.createMany({ data: Object.values(world.codes) })]
			: []),
		prisma.econCodeClaim.deleteMany(),
		...(Object.keys(world.claims).length
			? [prisma.econCodeClaim.createMany({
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
		prisma.econPrivateRoom.deleteMany(),
		...(world.rooms.length
			? [prisma.econPrivateRoom.createMany({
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
		prisma.econAiSession.deleteMany(),
		...(world.sessions.length
			? [prisma.econAiSession.createMany({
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
	]);
}

async function mutate(fn) {
	const world = await load();
	const result = await fn(world);
	await save(world);
	return result;
}

module.exports = { load, save, mutate, userFromRow, userToData, guildFromRow, guildToData };
