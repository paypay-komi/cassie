const db = require("../../db");
const altGuard = require("../../lib/altGuard");
const { verifyToken } = require("../../lib/verifyToken");

module.exports = {
	path: "/api/verify-context",
	method: "get",

	handler: async (req, res) => {
		const verified = verifyToken(req.query?.token);
		if (!verified) {
			return res.status(401).json({ ok: false, error: "invalid or expired link" });
		}

		const { guildId, userId } = verified;
		try {
			const cfg = await altGuard.getConfig(db.prisma, guildId);
			const existing = await db.prisma.memberVerification.findUnique({
				where: { guildId_userId: { guildId, userId } },
			});
			const altCfg = await db.prisma.altDetectionConfig
				.findUnique({ where: { guildId } })
				.catch(() => null);
			const client = req.app?.locals?.client;
			const guild =
				client?.guilds?.cache?.get(guildId) ||
				(client?.guilds?.fetch
					? await client.guilds.fetch(guildId).catch(() => null)
					: null);
			const guildName = guild?.name || null;

			// A DB row can still say "verified" after a ban/unban or manual role
			// removal. Treat the member as unverified if the verified role is gone
			// so the page lets them verify again and re-grant access.
			let hasRole = true;
			if (existing?.status === "verified" && cfg?.verifyRoleId) {
				const member =
					guild?.members?.cache?.get(userId) ||
					(guild?.members?.fetch
						? await guild.members.fetch(userId).catch(() => null)
						: null);
				hasRole = Boolean(member?.roles?.cache?.has?.(cfg.verifyRoleId));
			}

			return res.json({
				ok: true,
				guildName,
				verified: existing?.status === "verified" && hasRole,
				retentionDays: cfg?.retentionDays || 90,
				active: Boolean(cfg?.enabled && cfg.verificationEnabled),
				globalHashing: true,
				globalMatching: altCfg
					? Boolean(altCfg.enabled && altCfg.globalIpMatchingEnabled)
					: Boolean(cfg?.globalMatching),
				globalHashRetentionDays: altCfg?.globalHashRetentionDays || 365,
			});
		} catch {
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
