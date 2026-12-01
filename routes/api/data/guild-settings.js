const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { parseServerMode } = require("../../../lib/meowSettings");

module.exports = {
	path: "/api/data/guild-settings",
	method: "get",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const guildId = req.query.guildId;
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const settings = await db.guild.get(guildId);

			return res.json({
				ok: true,
				prefix: settings.prefix || "c.",
				meowMode: parseServerMode(settings.meowMode) || "default_on",
			});
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
