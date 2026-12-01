const { requireGuildAccess } = require("../../../lib/guildGuard");
const {
	MAX_SERVER_LIMIT,
	parseLimit,
	updateSettings,
} = require("../../../lib/marriages");

module.exports = {
	path: "/api/data/guild-marriages-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, scope, limit } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}

		const patch = {};
		if (scope !== undefined) {
			if (scope !== "global" && scope !== "server") {
				return res.status(400).json({ ok: false, error: "invalid scope" });
			}
			patch.scope = scope;
		}
		if (limit !== undefined) {
			const parsed = parseLimit(limit);
			if (parsed === null) {
				return res
					.status(400)
					.json({ ok: false, error: "invalid limit" });
			}
			patch.limit = parsed;
		}
		if (!Object.keys(patch).length) {
			return res.status(400).json({ ok: false, error: "no changes" });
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
			const settings = await updateSettings(guildId, patch);
			return res.json({
				ok: true,
				settings,
				maxLimit: MAX_SERVER_LIMIT,
			});
		} catch (err) {
			console.error("[guild-marriages-update]", err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
