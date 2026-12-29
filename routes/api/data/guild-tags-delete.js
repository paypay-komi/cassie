const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");

module.exports = {
	path: "/api/data/guild-tags-delete",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, name } = req.body || {};
		if (!guildId || !name) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		if (typeof name !== "string") {
			return res.status(400).json({ ok: false, error: "invalid tag name" });
		}

		try {
			const { count } = await db.prisma.guildTag.deleteMany({ where: { guildId, name } });
			if (!count) {
				return res.status(404).json({ ok: false, error: "tag not found" });
			}

			return res.json({ ok: true });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
