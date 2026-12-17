const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { withPrismaHttp } = require("../../../lib/prismaHttp");

module.exports = {
	path: "/api/data/guild-shop",
	method: "get",
	async handler(req, res) {
		if (!req.session?.user) return res.status(401).json({ ok: false, error: "unauthorized" });
		const guildId = req.query.guildId;
		if (!guildId) return res.status(400).json({ ok: false, error: "missing guildId" });
		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });
		return withPrismaHttp(res, async () => {
			const items = await db.prisma.shopItem.findMany({
				where: { guildId },
				orderBy: [{ price: "asc" }, { name: "asc" }],
			});
			return res.json({ ok: true, items });
		});
	},
};
