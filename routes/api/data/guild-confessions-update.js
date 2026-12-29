const db = require("../../../db");
const { guard } = require("../../../lib/dashboardGuard");
const { withPrismaHttp } = require("../../../lib/prismaHttp");

function channelOrNull(value) {
	return value && /^\d{17,20}$/.test(value) ? value : null;
}

module.exports = {
	path: "/api/data/guild-confessions-update",
	method: "post",
	async handler(req, res) {
		const guildId = await guard(req, res);
		if (!guildId) return;
		return withPrismaHttp(res, async () => {
			const { config } = req.body || {};
			const channelId = channelOrNull(config?.channelId);
			const logChannelId = channelOrNull(config?.logChannelId);
			if (config?.enabled && !channelId) {
				return res.status(400).json({ ok: false, error: "Pick a channel before enabling confessions." });
			}
			const saved = await db.prisma.confessionConfig.upsert({
				where: { guildId },
				create: {
					guildId,
					channelId,
					logChannelId,
					enabled: !!config?.enabled && !!channelId,
				},
				update: {
					channelId,
					logChannelId,
					enabled: !!config?.enabled && !!channelId,
				},
			});
			return res.json({ ok: true, config: saved });
		});
	},
};
