const { requireGuildAccess } = require("../../../lib/guildGuard");
const { MAX_SERVER_LIMIT, getSettings } = require("../../../lib/marriages");

module.exports = {
	path: "/api/data/guild-marriages",
	method: "get",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const guildId = req.query.guildId;
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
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
			const settings = await getSettings(guildId);
			return res.json({
				ok: true,
				settings,
				maxLimit: MAX_SERVER_LIMIT,
			});
		} catch (err) {
			console.error("[guild-marriages]", err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
