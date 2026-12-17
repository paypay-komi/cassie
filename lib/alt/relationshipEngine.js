// Relationship graph primitives: evidence -> edge -> confidence.
//
// Edge confidence is a noisy-OR of the evidence weights (multiple independent
// signals raise confidence, but never above 100). Path confidence is a
// multiplicative product so a multi-hop chain can never inherit the full
// confidence of a single strong edge.
const { confidenceLabel, signalEnabled } = require("./config");

function clampWeight(value, fallback = 0) {
	const n = Number(value);
	if (!Number.isFinite(n)) return fallback;
	return Math.max(0, Math.min(100, Math.round(n)));
}

function pairKey(userAId, userBId) {
	const a = String(userAId || "");
	const b = String(userBId || "");
	if (!a || !b || a === b) return null;
	return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function noisyOr(weights) {
	let remaining = 1;
	for (const raw of weights || []) {
		const w = clampWeight(raw);
		remaining *= 1 - w / 100;
	}
	return Math.max(0, Math.min(100, Math.round((1 - remaining) * 100 + 1e-9)));
}

// Multiplicative path confidence: 100 * product(edge / 100).
function pathConfidence(edges) {
	let p = 1;
	for (const raw of edges || []) p *= clampWeight(raw) / 100;
	return Math.max(0, Math.min(100, Math.round(p * 100)));
}

/** Return the configured weight, or 0 when the signal is disabled. */
function weightForType(config, type) {
	if (!signalEnabled(config, type)) return 0;
	const map = {
		guild_ip: config?.guildIpWeight,
		global_ip: config?.globalIpWeight,
		subnet: config?.subnetWeight,
		device_fp: config?.deviceFpWeight,
		browser_fp: config?.browserFpWeight,
		soft_fp: config?.softFpWeight,
		tls_fp: config?.tlsFpWeight,
		asn_fp: config?.asnFpWeight,
		behavior_fp: config?.behaviorFpWeight,
		household: config?.householdWeight,
		invite_path: config?.invitePathWeight,
		shared_server: config?.sharedServerWeight,
		join_timing: config?.joinTimingWeight,
		ban_pattern: config?.banPatternWeight,
		manual: 100,
	};
	return clampWeight(map[type], 0);
}

// Re-derive an edge for one guild from its stored evidence types. This is what
// makes weights and signal switches per-guild even though the graph is global.
/**
 * Recompute one global edge for a specific guild using that guild's weights
 * and signal switches. This is the per-guild read model for the shared graph.
 */
function effectiveRelationship(rel, config, { allowGlobalIp = true } = {}) {
	if (!rel) return null;
	const types = (rel.types || []).filter(
		(type) => signalEnabled(config, type) && (allowGlobalIp || type !== "global_ip"),
	);
	if (!types.length) return null;
	const confidence = noisyOr(types.map((type) => weightForType(config, type)));
	return {
		...rel,
		types,
		confidence,
		confidenceLabel: confidenceLabel(confidence),
		hasDirectIp:
			types.includes("guild_ip") ||
			(allowGlobalIp && types.includes("global_ip")),
	};
}

function summarize(evidence) {
	const types = [...new Set((evidence || []).map((e) => e.type))];
	const confidence = noisyOr((evidence || []).map((e) => e.weight));
	const hasDirectIp = types.includes("guild_ip") || types.includes("global_ip");
	const times = (evidence || [])
		.map((e) => new Date(e.observedAt).getTime())
		.filter((n) => Number.isFinite(n));
	return {
		confidence,
		confidenceLabel: confidenceLabel(confidence),
		hasDirectIp,
		types,
		evidenceCount: (evidence || []).length,
		firstSeenAt: times.length ? new Date(Math.min(...times)) : new Date(),
		lastSeenAt: times.length ? new Date(Math.max(...times)) : new Date(),
	};
}

/** Upsert the global cached relationship from all stored evidence. */
async function recomputePair(prisma, userAId, userBId) {
	const key = pairKey(userAId, userBId);
	if (!key) return null;
	const evidence = await prisma.altEvidence.findMany({ where: { pairKey: key } });
	if (!evidence.length) {
		await prisma.altRelationship.deleteMany({ where: { pairKey: key } });
		return null;
	}
	const [a, b] = key.split(":");
	const summary = summarize(evidence);
	return prisma.altRelationship.upsert({
		where: { pairKey: key },
		create: {
			pairKey: key,
			userAId: a,
			userBId: b,
			confidence: summary.confidence,
			evidenceCount: summary.evidenceCount,
			hasDirectIp: summary.hasDirectIp,
			types: summary.types,
			firstSeenAt: summary.firstSeenAt,
			lastSeenAt: summary.lastSeenAt,
		},
		update: {
			confidence: summary.confidence,
			evidenceCount: summary.evidenceCount,
			hasDirectIp: summary.hasDirectIp,
			types: summary.types,
			lastSeenAt: summary.lastSeenAt,
		},
	});
}

/**
 * Idempotently record one evidence row for a pair. Global evidence uses a
 * null guildId; a partial unique index prevents concurrent duplicates.
 */
async function recordEvidence(
	prisma,
	{
		userAId,
		userBId,
		type,
		weight,
		guildId = null,
		source = null,
		metadata = null,
		observedAt = new Date(),
		expiresAt = null,
	},
) {
	const key = pairKey(userAId, userBId);
	if (!key || !type) return null;
	const [a, b] = key.split(":");
	const where = { pairKey: key, type, guildId: guildId ?? null };
	const existing = await prisma.altEvidence.findFirst({ where });
	const data = {
		weight: clampWeight(weight),
		source,
		metadata,
		observedAt,
		expiresAt,
	};
	if (existing) {
		await prisma.altEvidence.update({ where: { id: existing.id }, data });
	} else {
		try {
			await prisma.altEvidence.create({
				data: { pairKey: key, userAId: a, userBId: b, type, guildId, ...data },
			});
		} catch (err) {
			if (err?.code !== "P2002") throw err;
			// A concurrent writer won the unique race. Update that row instead.
			const row = await prisma.altEvidence.findFirst({ where });
			if (!row) throw err;
			await prisma.altEvidence.update({ where: { id: row.id }, data });
		}
	}
	return recomputePair(prisma, a, b);
}

async function recordObservation(
	prisma,
	{ userId, guildId = null, type, source = null, globalHashVersion = null, metadata = null },
) {
	if (!userId || !type) return null;
	const now = new Date();
	await prisma.altAccount.upsert({
		where: { userId },
		create: { userId, firstSeenAt: now, lastSeenAt: now, observationCount: 1 },
		update: { lastSeenAt: now, observationCount: { increment: 1 } },
	});
	return prisma.altObservation.create({
		data: { userId, guildId, type, source, globalHashVersion, metadata, observedAt: now },
	});
}

module.exports = {
	clampWeight,
	pairKey,
	noisyOr,
	pathConfidence,
	weightForType,
	effectiveRelationship,
	summarize,
	recomputePair,
	recordEvidence,
	recordObservation,
};
