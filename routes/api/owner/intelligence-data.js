const { requireOwner } = require("../../../lib/ownerGuard");
const { getLogger } = require("../../../lib/logger");

const log = getLogger("OwnerIntelligence");

module.exports = {
	path: "/api/owner/intelligence/data",
	method: "get",

	handler: async (req, res) => {
		const guard = requireOwner(req);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		const prisma =
			req.app?.locals?.client?.db?.prisma || require("../../../db").prisma;
		if (!prisma?.altDetection) {
			return res.status(503).json({ ok: false, error: "db_unavailable" });
		}

		try {
			await prisma.altAuditLog
				.create({
					data: {
						guildId: null,
						actorId: req.session?.user?.id || null,
						action: "owner_intelligence_view",
						metadata: { route: "/api/owner/intelligence/data" },
					},
				})
				.catch(() => {});
			const [
				accounts,
				relationships,
				evidence,
				detections,
				activeBans,
				globalHashes,
				configs,
				pendingJobs,
				topRelationships,
				recentDetections,
				recentBans,
				recentAudit,
				pendingByGuild,
				bansByGuild,
			] = await Promise.all([
				prisma.altAccount.count(),
				prisma.altRelationship.count(),
				prisma.altEvidence.count(),
				prisma.altDetection.count(),
				prisma.altBan.count({ where: { active: true } }),
				prisma.globalIpAssociation.count(),
				prisma.altDetectionConfig.findMany({
					include: { _count: { select: { rules: true, exemptions: true } } },
					orderBy: { guildId: "asc" },
					take: 250,
				}),
				prisma.altJob.count({ where: { status: { in: ["pending", "running"] } } }),
				prisma.altRelationship.findMany({
					orderBy: { confidence: "desc" },
					take: 25,
				}),
				prisma.altDetection.findMany({
					orderBy: { createdAt: "desc" },
					take: 25,
				}),
				prisma.altBan.findMany({
					orderBy: { bannedAt: "desc" },
					take: 15,
				}),
				prisma.altAuditLog.findMany({
					orderBy: { createdAt: "desc" },
					take: 25,
				}),
				prisma.altDetection.groupBy({
					by: ["guildId"],
					where: { status: { in: ["pending", "notified"] } },
					_count: { _all: true },
				}),
				prisma.altBan.groupBy({
					by: ["guildId"],
					where: { active: true },
					_count: { _all: true },
				}),
			]);

			const client = req.app?.locals?.client;
			const pendingMap = new Map(
				pendingByGuild.map((row) => [row.guildId, row._count?._all ?? 0]),
			);
			const bansMap = new Map(
				bansByGuild.map((row) => [row.guildId, row._count?._all ?? 0]),
			);
			const guildRows = configs.map((config) => ({
				guildId: config.guildId,
				guildName: client?.guilds?.cache?.get(config.guildId)?.name || null,
				enabled: config.enabled,
				globalIpMatchingEnabled: config.globalIpMatchingEnabled,
				autoEnforceEnabled: config.autoEnforceEnabled,
				requireReview: config.requireReview,
				minConfidence: config.minConfidence,
				rules: config._count?.rules ?? 0,
				exemptions: config._count?.exemptions ?? 0,
				pending: pendingMap.get(config.guildId) || 0,
				activeBans: bansMap.get(config.guildId) || 0,
			}));

			res.set("Cache-Control", "no-store");
			return res.json({
				ok: true,
				stats: {
					accounts,
					relationships,
					evidence,
					detections,
					activeBans,
					globalHashes,
					guilds: configs.length,
					enabledGuilds: configs.filter((c) => c.enabled).length,
					pendingJobs,
				},
				guilds: guildRows,
				topRelationships,
				recentDetections,
				recentBans,
				recentAudit,
			});
		} catch (err) {
			log.error("Failed to load owner intelligence:", err);
			return res.status(500).json({ ok: false, error: "intelligence_failed" });
		}
	},
};