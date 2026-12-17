const db = require("../../db");
const altGuard = require("../../lib/altGuard");
const verifyBind = require("../../lib/verifyBind");
const { verifyToken } = require("../../lib/verifyToken");
const { ensureVerifiedRole } = require("../../lib/verifyRoles");
const { getLogger } = require("../../lib/logger");

const log = getLogger("AltGuardVerify");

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

			// A DB row can still say "verified" after a ban/unban, a rejoin, a
			// manual role removal, or a role configured after members already
			// verified. Restore the role here instead of making them verify again.
			let hasRole = true;
			if (existing?.status === "verified" && cfg?.verifyRoleId) {
				const member =
					guild?.members?.cache?.get(userId) ||
					(guild?.members?.fetch
						? await guild.members.fetch(userId).catch(() => null)
						: null);
				const role = await ensureVerifiedRole(
					member,
					cfg,
					"Alt-guard: restore verified role",
				);
				hasRole = role.hasRole;
				if (!role.ok) {
					log.warn?.(
						`could not restore verified role for ${userId}: ${role.error}`,
					);
				}
			}

			const alreadyVerified = existing?.status === "verified" && hasRole;
			let bind = null;
			if (!alreadyVerified && cfg?.enabled && cfg.verificationEnabled) {
				const ipHash = altGuard.hashIp(guildId, altGuard.getClientIp(req));
				bind = await verifyBind
					.createBind(db.prisma, res, { guildId, userId, req, ipHash })
					.catch((err) => {
						log.warn?.(`verify bind create failed: ${err.message}`);
						return null;
					});
				verifyBind.sweepExpired(db.prisma).catch(() => {});
			}

			return res.json({
				ok: true,
				guildName,
				verified: alreadyVerified,
				active: Boolean(cfg?.enabled && cfg.verificationEnabled),
				globalHashing: true,
				globalMatching: altCfg
					? Boolean(altCfg.enabled && altCfg.globalIpMatchingEnabled)
					: Boolean(cfg?.globalMatching),
				bindId: bind?.bindId || null,
				nonce: bind?.nonce || null,
			});
		} catch {
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
