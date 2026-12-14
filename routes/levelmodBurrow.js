// Public burrow board. Vanity slug is chosen with c.levelmod vanity.
const { renderBurrowPage } = require("../lib/levelmod/defaults");

module.exports = {
	path: "/burrow/:slug",
	method: "get",
	handler: async (req, res) => {
		try {
			const client = req.app?.locals?.client;
			const prisma = client?.db?.prisma;
			if (!prisma?.levelmodGuild) return res.status(503).send("The burrow board is napping.");
			const slug = String(req.params.slug || "").toLowerCase();
			const settings = await prisma.levelmodGuild.findUnique({ where: { vanitySlug: slug } });
			if (!settings?.lbPublic) return res.status(404).send("No burrow by that name.");
			const rows = await prisma.memberXP.findMany({
				where: { guildId: settings.guildId, xp: { gt: 0 } },
				orderBy: { xp: "desc" },
				take: 25,
			});
			const guild = client.guilds?.cache?.get(settings.guildId);
			const named = [];
			for (const row of rows) {
				const user = client.users?.cache?.get(row.userId);
				named.push({
					name: user?.username || row.userId,
					userId: row.userId,
					level: row.level,
					xp: row.xp.toString(),
				});
			}
			res.set("Cache-Control", "public, max-age=60");
			res.type("html").send(renderBurrowPage({
				guildName: guild?.name || "Burrow",
				slug,
				rows: named,
			}));
		} catch (err) {
			console.error(err);
			res.status(500).send("The burrow board stumbled.");
		}
	},
};
