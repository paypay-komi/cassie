const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { parseServerMode } = require("../../../lib/meowSettings");

module.exports = {
	path: "/api/data/guild-settings-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, prefix, meowMode } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}

		const updates = {};
		if (prefix !== undefined) {
			if (typeof prefix !== "string" || prefix.length > 10) {
				return res.status(400).json({ ok: false, error: "invalid prefix" });
			}
			updates.prefix = prefix;
		}
		if (meowMode !== undefined) {
			const parsed = parseServerMode(meowMode);
			if (!parsed) {
				return res.status(400).json({ ok: false, error: "invalid meowMode" });
			}
			updates.meowMode = parsed;
		}
		if (!Object.keys(updates).length) {
			return res.status(400).json({ ok: false, error: "no changes" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			await db.guild.update(guildId, updates);

			return res.json({ ok: true, ...updates });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
