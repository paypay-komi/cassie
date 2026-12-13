const db = require("../../../db");
const { guard } = require("../../../lib/dashboardGuard");

module.exports = {
	path: "/api/data/guild-suggestions",
	method: "get",
	async handler(req, res) {
		const guildId = await guard(req, res);
		if (!guildId) return;
		const config = await db.prisma.suggestionConfig.findUnique({ where: { guildId } });
		const recent = await db.prisma.suggestion.findMany({
			where: { guildId },
			orderBy: { number: "desc" },
			take: 15,
			select: { number: true, status: true, content: true },
		});
		return res.json({ ok: true, config, recent });
	},
};
