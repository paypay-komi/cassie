const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");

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

		try {
			const data = {};
			if (config.channelId !== undefined) data.channelId = config.channelId;
			if (config.message !== undefined) data.message = config.message;
			if (config.enabled !== undefined) data.enabled = !!config.enabled;

			const result = await db.prisma.guildWelcomeConfig.upsert({
				where: { guildId },
				create: { guildId, ...data },
				update: data,
			});
			return res.json({ ok: true, config: result });
		} catch {
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};