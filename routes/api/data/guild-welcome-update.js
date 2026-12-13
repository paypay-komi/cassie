const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { withPrismaHttp } = require("../../../lib/prismaHttp");

module.exports = {
	path: "/api/data/guild-welcome-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, config } = req.body || {};
		if (!guildId || !config || typeof config !== "object") {
			return res.status(400).json({ ok: false, error: "missing fields" });
		}

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		return withPrismaHttp(res, async () => {
			const data = {};
			if (config.channelId !== undefined) data.channelId = config.channelId;
			if (config.message !== undefined) data.message = config.message;
			if (config.enabled !== undefined) data.enabled = !!config.enabled;
			if (config.dmEnabled !== undefined) data.dmEnabled = !!config.dmEnabled;
			if (config.dmMessage !== undefined) {
				data.dmMessage = config.dmMessage ? String(config.dmMessage).slice(0, 1000) : null;
			}
			if (config.reactEmoji !== undefined) {
				const emoji = String(config.reactEmoji || "").trim().slice(0, 64);
				data.reactEmoji = emoji || null;
			}

			const result = await db.prisma.guildWelcomeConfig.upsert({
				where: { guildId },
				create: { guildId, ...data },
				update: data,
			});
			return res.json({ ok: true, config: result });
		});
	},
};