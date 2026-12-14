const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");

module.exports = {
	path: "/api/data/utility-audit",
	method: "get",

	handler: async (req, res) => {
		if (!req.session?.user) return res.status(401).json({ ok: false, error: "unauthorized" });
		const guildId = req.query.guildId;
		if (!guildId) return res.status(400).json({ ok: false, error: "missing guildId" });
		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });
		try {
			const entries = await db.prisma.utilityAuditEntry.findMany({
				where: { guildId: String(guildId) },
				orderBy: { createdAt: "desc" },
				take: 40,
			});
			return res.json({
				ok: true,
				entries: entries.map((entry) => ({
					id: entry.id,
					userId: entry.userId,
					action: entry.action,
					detail: entry.detail,
					createdAt: entry.createdAt,
				})),
			});
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
