const { verifyToken } = require("../../lib/timezoneToken");

function loginPath(token) {
	const next = `/timezone?token=${encodeURIComponent(token || "")}`;
	return `/login?next=${encodeURIComponent(next)}`;
}

module.exports = {
	path: "/api/timezone-context",
	method: "get",

	handler: (req, res) => {
		const token = req.query?.token;
		const verified = verifyToken(token);
		if (!verified) {
			return res.status(401).json({ ok: false, error: "invalid or expired link" });
		}

		const user = req.session?.user;
		if (!user) {
			return res.json({
				ok: true,
				ready: false,
				loginRequired: true,
				loginUrl: loginPath(token),
			});
		}
		if (String(user.id) !== String(verified.userId)) {
			return res.json({
				ok: true,
				ready: false,
				wrongAccount: true,
				loginUrl: loginPath(token),
				error:
					"This link belongs to a different Discord account. Sign in with the account that ran the command.",
			});
		}
		return res.json({ ok: true, ready: true });
	},
};
