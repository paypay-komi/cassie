const db = require("../../db");
const ct = require("countries-and-timezones");
const { verifyToken } = require("../../lib/timezoneToken");

const KNOWN_TIMEZONES = new Set(Object.keys(ct.getAllTimezones()));

function loginPath(token) {
	const next = `/timezone?token=${encodeURIComponent(token || "")}`;
	return `/login?next=${encodeURIComponent(next)}`;
}

module.exports = {
	path: "/api/timezone-auto",
	method: "post",

	handler: async (req, res) => {
		const body = req.body || {};
		const verified = verifyToken(body.token);
		if (!verified) {
			return res.status(401).json({ ok: false, error: "invalid or expired link" });
		}

		// The link must be used by the Discord account it was generated for.
		const user = req.session?.user;
		if (!user) {
			return res.status(401).json({
				ok: false,
				error: "login_required",
				loginRequired: true,
				loginUrl: loginPath(body.token),
			});
		}
		if (String(user.id) !== String(verified.userId)) {
			return res.status(403).json({
				ok: false,
				error: "wrong_account",
				wrongAccount: true,
				loginUrl: loginPath(body.token),
			});
		}

		const timeZone = String(body.timeZone || "");
		if (!KNOWN_TIMEZONES.has(timeZone)) {
			return res.status(400).json({ ok: false, error: "unknown timezone" });
		}

		let timeFormat = "12H";
		if (body.timeFormat !== undefined && body.timeFormat !== null) {
			timeFormat = String(body.timeFormat);
			if (timeFormat !== "12H" && timeFormat !== "24H") {
				return res.status(400).json({ ok: false, error: "invalid timeFormat" });
			}
		}

		try {
			await db.prisma.userTimezone.upsert({
				where: { userId: verified.userId },
				update: { timeZoneString: timeZone, minsOffset: 0, timeFormat },
				create: {
					userId: verified.userId,
					timeZoneString: timeZone,
					minsOffset: 0,
					timeFormat,
				},
			});
			return res.json({ ok: true, timeZone, timeFormat });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
