const { requireOwner } = require("../../../lib/ownerGuard");
const { lockOwnerVisits } = require("../../../lib/webVisitAnalytics");

module.exports = {
	path: "/api/owner/visits/lock",
	method: "post",
	handler: (req, res) => {
		const guard = requireOwner(req);
		if (!guard.ok) {
			return res.status(404).json({ ok: false, error: "not_found" });
		}

		lockOwnerVisits(req);
		req.session.save((err) => {
			if (err) {
				return res.status(500).json({ ok: false, error: "session_error" });
			}
			res.json({ ok: true });
		});
	},
};
