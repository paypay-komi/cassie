// JSON twin of the public burrow board.
module.exports = {
	path: "/api/levelmod/burrow/:slug",
	method: "get",
	handler: async (req, res) => {
		try {
			const client = req.app?.locals?.client;
			const prisma = client?.db?.prisma;
			if (!prisma?.levelmodGuild) return res.status(503).json({ ok: false, error: "not_ready" });
			const slug = String(req.params.slug || "").toLowerCase();
			const settings = await prisma.levelmodGuild.findUnique({ where: { vanitySlug: slug } });
			if (!settings?.lbPublic) return res.status(404).json({ ok: false, error: "not_found" });
			const rows = await prisma.memberXP.findMany({
				where: { guildId: settings.guildId, xp: { gt: 0 } },
				orderBy: { xp: "desc" },
				take: 25,
			});
			res.set("Cache-Control", "public, max-age=60");
			res.json({
				ok: true,
				slug,
				rows: rows.map((row) => ({
					userId: row.userId,
					level: row.level,
					xp: row.xp.toString(),
				})),
			});
		} catch (err) {
			console.error(err);
			res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
