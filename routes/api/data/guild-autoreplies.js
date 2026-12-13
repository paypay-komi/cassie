const db = require("../../../db");
const { guard } = require("../../../lib/dashboardGuard");

module.exports = {
	path: "/api/data/guild-autoreplies",
	method: "get",
	async handler(req, res) {
		const guildId = await guard(req, res);
		if (!guildId) return;
		const rows = await db.prisma.autoReply.findMany({
			where: { guildId },
			orderBy: { createdAt: "asc" },
		});
		return res.json({ ok: true, rows });
	},
};
