const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { buildModConfigUpdate, saveModConfig } = require("../../../lib/modConfig");

module.exports = {
	path: "/api/data/guild-muted-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, config, muteType } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}
		if (!config || typeof config !== "object") {
			return res.status(400).json({ ok: false, error: "missing config" });
		}
		if (muteType !== "imute" && muteType !== "rmute") {
			return res.status(400).json({ ok: false, error: "muteType must be 'imute' or 'rmute'" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const { data, error } = await buildModConfigUpdate(req.app?.locals?.client, guildId, config);
			if (error) return res.status(400).json({ ok: false, error });

			const model = muteType === "imute" ? "imuteConfig" : "rmuteConfig";
			const result = await saveModConfig(db.prisma, model, guildId, data);

			return res.json({ ok: true, config: result });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
