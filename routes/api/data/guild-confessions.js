const db = require("../../../db");
const { guard } = require("../../../lib/dashboardGuard");
const { withPrismaHttp } = require("../../../lib/prismaHttp");

module.exports = {
	path: "/api/data/guild-confessions",
	method: "get",
	async handler(req, res) {
		const guildId = await guard(req, res);
		if (!guildId) return;
		return withPrismaHttp(res, async () => {
			const config = await db.prisma.confessionConfig.findUnique({ where: { guildId } });
			return res.json({ ok: true, config });
		});
	},
};
