const path = require("path");
const { requireOwner } = require("../lib/ownerGuard");

module.exports = {
	path: "/owner/visits",
	method: "get",
	handler: (req, res) => {
		console.log("Owner visits page requested");
		console.log("Request received from:", req.ip);
		const userAgent = req.headers["user-agent"] || "Unknown";
		console.log("User-Agent:", userAgent);
		const referer = req.headers["referer"] || "No referer";
		console.log("Referer:", referer);
		const xForwardedFor =
			req.headers["x-forwarded-for"] || "No X-Forwarded-For header";
		console.log("X-Forwarded-For:", xForwardedFor);
		console.log("Request headers:", req.headers);
		console.log("req.session:", req.session);
		const guard = requireOwner(req);
		if (!guard.ok) {
			return res
				.status(404)
				.sendFile(path.join(process.cwd(), "views", "404.html"));
		}
		res.set("Cache-Control", "no-store");
		res.sendFile(path.join(process.cwd(), "views", "owner-visits.html"));
	},
};
