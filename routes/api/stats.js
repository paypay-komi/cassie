const { getSiteStats } = require("../../lib/siteStats");

module.exports = {
	path: "/api/stats",
	method: "get",

	handler: async (req, res) => {
		try {
			const client = req.app?.locals?.client;
			if (!client) {
				return res.json({ ok: false, error: "client not available" });
			}

			const stats = await getSiteStats(client);
			res.set("Cache-Control", "no-store");
			res.json(stats);
		} catch (err) {
			console.error(err);
			res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
