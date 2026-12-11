const {
	listSupporters,
	getSupporterTotals,
} = require("../../lib/supporters");

module.exports = {
	path: "/api/supporters",
	method: "get",
	handler: async (req, res) => {
		try {
			const limit = Math.min(
				Math.max(Number(req.query?.limit) || 100, 1),
				200,
			);
			const [supporters, totals] = await Promise.all([
				listSupporters({ limit }),
				getSupporterTotals(),
			]);

			res.set("Cache-Control", "public, max-age=60");
			res.json({
				ok: true,
				totals,
				supporters: supporters.map((s) => ({
					name: s.displayName || "A supporter",
					avatarUrl: s.avatarUrl || null,
					tier: s.tier,
					totalCents: s.totalCents,
					currency: s.currency,
					purchases: s.purchases,
					monthly: s.source === "discord_subscription",
					since: s.createdAt,
				})),
			});
		} catch (err) {
			res.status(500).json({ ok: false, error: "Could not load supporters." });
		}
	},
};
