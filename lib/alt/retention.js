// Retention for global hashes, relationship evidence, observations, and
// resolved detections. Global hashes are not guild-scoped, so the shortest
// configured retention across guilds wins (privacy-conservative).
const relationshipEngine = require("./relationshipEngine");
const { getLogger } = require("../logger");

const log = getLogger("AltRetention");

const DEFAULT_DAYS = 365;
const IP_EVIDENCE = ["guild_ip", "global_ip", "subnet", "shared_server", "join_timing", "ban_pattern"];

function daysAgo(now, days) {
	return new Date(now.getTime() - Math.max(1, Number(days) || DEFAULT_DAYS) * 86400000);
}

/**
 * Delete data past its configured retention window. Global hashes use the
 * shortest configured guild window because they are not guild-scoped. Returns
 * counts for logging; individual failures are isolated per table.
 */
async function runRetention(prisma, now = new Date()) {
	const result = {
		globalDays: DEFAULT_DAYS,
		globalHashes: 0,
		evidence: 0,
		observations: 0,
		accounts: 0,
		detections: 0,
		ruleDetections: 0,
		notifications: 0,
		audit: 0,
		jobs: 0,
		bans: 0,
		stuckActions: 0,
	};
	if (!prisma?.altEvidence?.findMany || !prisma?.globalIpAssociation?.deleteMany) {
		return result;
	}

	const configs = await prisma.altDetectionConfig
		.findMany({
			select: {
				guildId: true,
				globalHashRetentionDays: true,
				detectionRetentionDays: true,
				rules: {
					where: { deleteAfterDays: { not: null } },
					select: {
						minConfidence: true,
						maxConfidence: true,
						deleteAfterDays: true,
					},
				},
			},
		})
		.catch((err) => {
			log.warn?.(`retention query failed: ${err.message}`);
			return [];
		});

	const globalDays = configs.length
		? Math.min(
				...configs.map((cfg) => Number(cfg.globalHashRetentionDays) || DEFAULT_DAYS),
			)
		: DEFAULT_DAYS;
	result.globalDays = globalDays;
	const globalCutoff = daysAgo(now, globalDays);

	const stalePairs = await prisma.altEvidence
		.findMany({
			where: { type: { in: IP_EVIDENCE }, observedAt: { lt: globalCutoff } },
			select: { pairKey: true },
			distinct: ["pairKey"],
			take: 1000,
		})
		.catch((err) => {
			log.warn?.(`retention query failed: ${err.message}`);
			return [];
		});

	result.globalHashes = (
		await prisma.globalIpAssociation
			.deleteMany({ where: { lastSeenAt: { lt: globalCutoff } } })
			.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				})
	).count;
	result.evidence = (
		await prisma.altEvidence
			.deleteMany({
				where: { type: { in: IP_EVIDENCE }, observedAt: { lt: globalCutoff } },
			})
			.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				})
	).count;
	result.observations = (
		await prisma.altObservation
			.deleteMany({ where: { observedAt: { lt: globalCutoff } } })
			.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				})
	).count;
	result.accounts = (
		await prisma.altAccount
			.deleteMany({ where: { lastSeenAt: { lt: globalCutoff } } })
			.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				})
	).count;
	result.notifications = (
		await prisma.altNotification
			.deleteMany({ where: { createdAt: { lt: globalCutoff } } })
			.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				})
	).count;
	result.audit = (
		await prisma.altAuditLog
			.deleteMany({ where: { createdAt: { lt: globalCutoff } } })
			.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				})
	).count;
	result.bans = (
		await prisma.altBan
			.deleteMany({
				where: { active: false, unbannedAt: { lt: globalCutoff } },
			})
			.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				})
	).count;
	result.jobs = (
		await prisma.altJob
			.deleteMany({
				where: {
					status: { in: ["done", "failed", "cancelled"] },
					updatedAt: { lt: new Date(now.getTime() - 7 * 86400000) },
				},
			})
			.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				})
	).count;

	if (prisma.altDetection?.updateMany) {
		result.stuckActions = (
			await prisma.altDetection
				.updateMany({
					where: {
						status: "actioning",
						updatedAt: { lt: new Date(now.getTime() - 15 * 60 * 1000) },
					},
					data: { status: "pending" },
				})
				.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				})
		).count;
	}

	for (const pairKey of [...new Set(stalePairs.map((row) => row.pairKey))]) {
		const [a, b] = pairKey.split(":");
		await relationshipEngine.recomputePair(prisma, a, b).catch(() => {});
	}

	for (const cfg of configs) {
		const cutoff = daysAgo(now, cfg.detectionRetentionDays || DEFAULT_DAYS);
		const removed = await prisma.altDetection
			.deleteMany({
				where: {
					guildId: cfg.guildId,
					createdAt: { lt: cutoff },
					status: { in: ["reviewed", "dismissed", "exempt", "actioned"] },
				},
			})
			.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				});
		result.detections += removed.count;

		for (const rule of cfg.rules || []) {
			if (!rule.deleteAfterDays) continue;
			const ruleCutoff = daysAgo(now, rule.deleteAfterDays);
			const ruleRemoved = await prisma.altDetection
				.deleteMany({
					where: {
						guildId: cfg.guildId,
						confidence: {
							gte: rule.minConfidence,
							lte: rule.maxConfidence,
						},
						status: { in: ["reviewed", "dismissed", "exempt", "actioned"] },
						OR: [
							{ reviewedAt: { lt: ruleCutoff } },
							{ reviewedAt: null, updatedAt: { lt: ruleCutoff } },
						],
					},
				})
				.catch((err) => {
					log.warn?.(`retention write failed: ${err.message}`);
					return { count: 0 };
				});
			result.ruleDetections += ruleRemoved.count;
		}
	}

	return result;
}

module.exports = {
	DEFAULT_DAYS,
	IP_EVIDENCE,
	runRetention,
};