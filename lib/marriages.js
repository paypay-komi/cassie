const db = require("../db");
const {
	DEFAULT_SCOPE,
	DEFAULT_SERVER_LIMIT,
	MAX_SERVER_LIMIT,
	normalizeConfig,
	parseLimit,
} = require("./marriageSettings");

const GLOBAL_SCOPE_ID = "global";

function canonicalPair(userId, spouseId) {
	return userId < spouseId
		? [userId, spouseId]
		: [spouseId, userId];
}

function toIso(value) {
	if (!value) return null;
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function getSettings(guildId) {
	if (!guildId) {
		return { scope: DEFAULT_SCOPE, limit: DEFAULT_SERVER_LIMIT };
	}

	const row = await db.prisma.guildMarriageSettings.findUnique({
		where: { guildId },
	});

	return normalizeConfig(row ?? {});
}

async function updateSettings(guildId, patch) {
	const current = await getSettings(guildId);
	const config = normalizeConfig({ ...current, ...patch });

	await db.prisma.guildMarriageSettings.upsert({
		where: { guildId },
		update: { scope: config.scope, limit: config.limit },
		create: {
			guildId,
			scope: config.scope,
			limit: config.limit,
		},
	});

	return config;
}

async function resolveScope(guildId) {
	if (!guildId) {
		return {
			scope: DEFAULT_SCOPE,
			scopeId: GLOBAL_SCOPE_ID,
			limit: DEFAULT_SERVER_LIMIT,
		};
	}

	const settings = await getSettings(guildId);
	if (settings.scope === "server") {
		return {
			scope: "server",
			scopeId: guildId,
			limit: settings.limit,
		};
	}

	return {
		scope: "global",
		scopeId: GLOBAL_SCOPE_ID,
		limit: null,
	};
}

function marriageWhere(scope, scopeId, userId) {
	return {
		scope,
		scopeId,
		OR: [{ user1Id: userId }, { user2Id: userId }],
	};
}

async function getMarriages(userId, guildId) {
	const { scope, scopeId } = await resolveScope(guildId);
	const rows = await db.prisma.marriage.findMany({
		where: marriageWhere(scope, scopeId, userId),
		orderBy: [{ since: "asc" }, { createdAt: "asc" }],
	});

	return rows.map((row) => ({
		spouseId: row.user1Id === userId ? row.user2Id : row.user1Id,
		since: toIso(row.since),
	}));
}

async function countMarriages(tx, scope, scopeId, userId) {
	return tx.marriage.count({
		where: marriageWhere(scope, scopeId, userId),
	});
}

async function addMarriage(userId, spouseId, guildId) {
	if (!userId || !spouseId || userId === spouseId) {
		return { ok: false, invalid: true };
	}

	const { scope, scopeId, limit } = await resolveScope(guildId);
	const [user1Id, user2Id] = canonicalPair(userId, spouseId);
	const since = new Date();

	try {
		return await db.prisma.$transaction(async (tx) => {
			const existing = await tx.marriage.findUnique({
				where: {
					scope_scopeId_user1Id_user2Id: {
						scope,
						scopeId,
						user1Id,
						user2Id,
					},
				},
			});

			if (existing) {
				return { ok: false, alreadyMarried: true };
			}

			if (scope === "server") {
				const userCount = await countMarriages(
					tx,
					scope,
					scopeId,
					userId,
				);
				if (userCount >= limit) {
					return {
						ok: false,
						limitReached: true,
						limit,
						limitedUserId: userId,
					};
				}

				const spouseCount = await countMarriages(
					tx,
					scope,
					scopeId,
					spouseId,
				);
				if (spouseCount >= limit) {
					return {
						ok: false,
						limitReached: true,
						limit,
						limitedUserId: spouseId,
					};
				}
			}

			await tx.marriage.create({
				data: { scope, scopeId, user1Id, user2Id, since },
			});

			return {
				ok: true,
				since: since.toISOString(),
				scope,
			};
		});
	} catch (err) {
		if (err?.code === "P2002") {
			return { ok: false, alreadyMarried: true };
		}
		throw err;
	}
}

async function removeMarriage(userId, spouseId, guildId) {
	if (!userId || !spouseId) return null;

	const { scope, scopeId } = await resolveScope(guildId);
	const [user1Id, user2Id] = canonicalPair(userId, spouseId);
	const marriage = await db.prisma.marriage.findUnique({
		where: {
			scope_scopeId_user1Id_user2Id: {
				scope,
				scopeId,
				user1Id,
				user2Id,
			},
		},
	});

	if (!marriage) return null;

	await db.prisma.marriage.delete({ where: { id: marriage.id } });

	return {
		spouseId,
		since: toIso(marriage.since),
		scope,
	};
}

module.exports = {
	MAX_SERVER_LIMIT,
	addMarriage,
	getMarriages,
	getSettings,
	parseLimit,
	removeMarriage,
	updateSettings,
};
