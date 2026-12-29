const db = require("../../../db");
const { guard } = require("../../../lib/dashboardGuard");
const { withPrismaHttp } = require("../../../lib/prismaHttp");

module.exports = {
	path: "/api/data/guild-suggestions-update",
	method: "post",
	async handler(req, res) {
		const guildId = await guard(req, res);
		if (!guildId) return;
		return withPrismaHttp(res, async () => {
			const { config } = req.body || {};
			const channelId =
				config?.channelId && /^\d{17,20}$/.test(config.channelId)
					? config.channelId
					: null;
			if (config?.enabled && !channelId) {
				return res.status(400).json({ ok: false, error: "Pick a channel before enabling suggestions." });
			}
			const saved = await db.prisma.suggestionConfig.upsert({
				where: { guildId },
				create: { guildId, channelId, enabled: !!config?.enabled && !!channelId },
				update: { channelId, enabled: !!config?.enabled && !!channelId },
			});
			return res.json({ ok: true, config: saved });
		});
	},
};
