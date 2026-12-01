const rateLimit = require("express-rate-limit");
const { requireOwner } = require("../../../lib/ownerGuard");
const { unlockOwnerVisits } = require("../../../lib/webVisitAnalytics");

const unlockLimiter = rateLimit({
	windowMs: 15 * 1000, // 15 seconds

	limit: 5,
	standardHeaders: true,
	legacyHeaders: false,
	skipSuccessfulRequests: true,
	message: { ok: false, error: "too_many_attempts" },
});

module.exports = {
	path: "/api/owner/visits/unlock",
	method: "post",
	middleware: [unlockLimiter],
	handler: (req, res) => {
		const guard = requireOwner(req);
		if (!guard.ok) {
			return res.status(404).json({ ok: false, error: "not_found" });
		}

		const result = unlockOwnerVisits(req, req.body?.password);
		if (!result.ok) {
			return res
				.status(result.status || 401)
				.json({ ok: false, error: result.error || "invalid" });
		}

		req.session.save((err) => {
			if (err) {
				return res
					.status(500)
					.json({ ok: false, error: "session_error" });
			}
			res.json({ ok: true });
		});
	},
};
