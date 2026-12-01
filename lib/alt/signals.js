// Additional relationship signals that do not come from consented IP data.
// They are deliberately weak and only raise confidence; they never trigger
// enforcement on their own.
const relationshipEngine = require("./relationshipEngine");
const { signalEnabled } = require("./config");

const JOIN_WINDOW_MS = 10 * 60 * 1000;

function setsFor(rows, key) {
	const map = new Map();
	for (const row of rows) {
		const id = String(row[key] || "");
		const guildId = String(row.guildId || "");
		if (!id || !guildId) continue;
		if (!map.has(id)) map.set(id, new Set());
		map.get(id).add(guildId);
	}
	return map;
}

async function sharedServers(prisma, userAId, userBId, excludeGuildId) {
	const rows = await prisma.altObservation.findMany({
		where: {
			userId: { in: [userAId, userBId] },
			guildId: { not: null },
		},
		select: { userId: true, guildId: true },
		distinct: ["userId", "guildId"],
	});
	const map = setsFor(rows, "userId");
	const a = map.get(String(userAId)) || new Set();
	const b = map.get(String(userBId)) || new Set();
	const shared = [...a].filter(
		(guildId) => b.has(guildId) && (!excludeGuildId || guildId !== String(excludeGuildId)),
	);
	return shared.length;
}

async function joinTiming(prisma, userAId, userBId) {
	const rows = await prisma.altObservation.findMany({
		where: {
			userId: { in: [userAId, userBId] },
			guildId: { not: null },
			type: { in: ["join", "verification"] },
		},
		select: { userId: true, guildId: true, observedAt: true },
		orderBy: { observedAt: "asc" },
	});
	const byGuild = new Map();
	for (const row of rows) {
		const guildId = String(row.guildId || "");
		if (!guildId) continue;
		if (!byGuild.has(guildId)) byGuild.set(guildId, new Map());
		const users = byGuild.get(guildId);
		const userId = String(row.userId);
		const at = new Date(row.observedAt).getTime();
		if (!Number.isFinite(at)) continue;
		if (!users.has(userId)) users.set(userId, at);
	}
	let best = null;
	for (const [guildId, users] of byGuild) {
		const a = users.get(String(userAId));
		const b = users.get(String(userBId));
		if (!a || !b) continue;
		const delta = Math.abs(a - b);
		if (delta > JOIN_WINDOW_MS) continue;
		if (!best || delta < best.delta) best = { guildId, delta };
	}
	return best;
}

async function banPattern(prisma, userAId, userBId) {
	const rows = await prisma.altBan.findMany({
		where: {
			userId: { in: [userAId, userBId] },
			active: true,
		},
		select: { userId: true, guildId: true },
	});
	const map = setsFor(rows, "userId");
	const a = map.get(String(userAId)) || new Set();
	const b = map.get(String(userBId)) || new Set();
	const shared = [...a].filter((guildId) => b.has(guildId));
	return shared.length;
}

async function recordPairSignals({
	prisma,
	config,
	userAId,
	userBId,
	excludeGuildId = null,
}) {
	if (!config || !userAId || !userBId || String(userAId) === String(userBId)) {
		return null;
	}

	const wantShared =
		signalEnabled(config, "shared_server") && Number(config.sharedServerWeight) > 0;
	const wantJoin =
		signalEnabled(config, "join_timing") && Number(config.joinTimingWeight) > 0;
	const wantBans =
		signalEnabled(config, "ban_pattern") && Number(config.banPatternWeight) > 0;

	const [sharedCount, timing, banCount] = await Promise.all([
		wantShared
			? sharedServers(prisma, userAId, userBId, excludeGuildId)
			: Promise.resolve(0),
		wantJoin ? joinTiming(prisma, userAId, userBId) : Promise.resolve(null),
		wantBans ? banPattern(prisma, userAId, userBId) : Promise.resolve(0),
	]);

	const writes = [];
	if (
		wantShared &&
		sharedCount >= Math.max(1, Number(config.sharedServersMin) || 2)
	) {
		const weight = Math.min(
			100,
			Number(config.sharedServerWeight) +
				Math.max(0, sharedCount - (config.sharedServersMin || 2)) * 5,
		);
		writes.push({
			type: "shared_server",
			weight,
			metadata: { sharedServers: sharedCount },
		});
	}
	if (wantJoin && timing) {
		writes.push({
			type: "join_timing",
			weight: Number(config.joinTimingWeight),
			metadata: { deltaSeconds: Math.round(timing.delta / 1000) },
		});
	}
	if (wantBans && banCount >= 2) {
		writes.push({
			type: "ban_pattern",
			weight: Math.min(100, Number(config.banPatternWeight) + (banCount - 2) * 10),
			metadata: { sharedBans: banCount },
		});
	}

	for (const write of writes) {
		await relationshipEngine.recordEvidence(prisma, {
			userAId,
			userBId,
			type: write.type,
			weight: write.weight,
			guildId: null,
			source: "signals",
			metadata: write.metadata,
			observedAt: new Date(),
		});
	}

	return relationshipEngine.recomputePair(prisma, userAId, userBId);
}

module.exports = {
	JOIN_WINDOW_MS,
	sharedServers,
	joinTiming,
	banPattern,
	recordPairSignals,
};