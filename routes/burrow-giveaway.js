const community = require("../lib/serverops/community");

module.exports = {
	path: "/burrow-giveaway/:slug",
	method: "get",
	handler: async (req, res) => {
		const slug = String(req.params.slug || "").slice(0, 16);
		try {
			const db = require("../db");
			const row = await db.prisma.serveropsGiveaway.findUnique({
				where: { publicSlug: slug },
				include: { entries: true },
			});
			if (!row) {
				res.status(404).type("html").send(community.publicPage({ prize: "This carrot was already eaten", ended: true }));
				return;
			}
			const winners = row.winnerIds ? row.winnerIds.split(",").filter(Boolean) : [];
			res.type("html").send(community.publicPage({
				prize: row.prize,
				host: row.hostId,
				endsAt: row.endsAt,
				entries: row.entries?.length || 0,
				winners,
				ended: row.ended,
			}));
		} catch {
			res.status(404).type("html").send("This burrow page is not open yet.");
		}
	},
};
