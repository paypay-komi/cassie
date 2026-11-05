const { getLogger } = require("../../../lib/logger");
const {
	getAnalytics,
	requireOwnerVisitsUnlocked,
} = require("../../../lib/webVisitAnalytics");

const log = getLogger("WebVisits");

module.exports = {
	path: "/api/owner/visits/data",
	method: "get",
	handler: async (req, res) => {
		const access = requireOwnerVisitsUnlocked(req);
		if (!access.ok) {
			return res
				.status(access.status)
				.json({ ok: false, error: access.error });
		}

		const prisma = req.app?.locals?.client?.db?.prisma;
		if (!prisma?.webVisit) {
			return res.status(503).json({ ok: false, error: "db_unavailable" });
		}

		try {
			const analytics = await getAnalytics(prisma, req.query.days);
			res.set("Cache-Control", "no-store");
			res.json({ ok: true, ...analytics });
		} catch (err) {
			log.error("Failed to load web visit analytics:", err);
			res.status(500).json({ ok: false, error: "analytics_failed" });
		}
	},
};
