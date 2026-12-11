const { getDonateData } = require("../../lib/donate");

module.exports = {
	path: "/api/donate",
	method: "get",
	handler: async (req, res) => {
		try {
			const data = await getDonateData();
			res.set("Cache-Control", "public, max-age=60");
			res.json({ ok: true, ...data });
		} catch {
			res.status(500).json({
				ok: false,
				error: "Could not load donation links.",
			});
		}
	},
};