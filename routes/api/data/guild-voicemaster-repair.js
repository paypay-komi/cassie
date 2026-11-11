const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const vm = require("../../../lib/voiceMaster");

module.exports = {
	path: "/api/data/guild-voicemaster-repair",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		const client = req.app?.locals?.client;
		if (!client) {
			return res.status(500).json({ ok: false, error: "client not available" });
		}

		const guild = await client.guilds.fetch(guildId).catch(() => null);
		if (!guild) {
			return res.status(404).json({ ok: false, error: "guild not found" });
		}

		try {
			const repaired = await vm.repairGuild({
				client,
				guild,
				prisma: db.prisma,
			});

			return res.json({
				ok: true,
				repaired: {
					categoryId: repaired.category.id,
					hubIds: repaired.hubs.map((hub) => hub.channelId),
					panelChannelId: repaired.panelChannel.id,
					panelMessageId: repaired.panelMessage.id,
					recreatedHubId: repaired.repairedHub?.channelId || null,
				},
			});
		} catch (err) {
			console.error("VoiceMaster repair failed:", err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
