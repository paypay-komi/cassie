const path = require("path");
const { requireOwner } = require("../lib/ownerGuard");

module.exports = {
	path: "/owner/intelligence",
	method: "get",
	handler: (req, res) => {
		const guard = requireOwner(req);
		if (!guard.ok) {
			return res
				.status(404)
				.sendFile(path.join(process.cwd(), "views", "404.html"));
		}
		res.set("Cache-Control", "no-store");
		res.sendFile(path.join(process.cwd(), "views", "owner-intelligence.html"));
	},
};