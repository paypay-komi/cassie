const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { ensureConfig } = require("../../../lib/automod");
const automod = require("../../../lib/automod");
const { parseDuration } = require("../../../lib/duration");

function bad(res, error) {
	return res.status(400).json({ ok: false, error });
}

module.exports = {
	path: "/api/data/guild-automod-strikes",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, action, strikes, strikeAction, duration } = req.body || {};
		if (!guildId || !action) {
			return bad(res, "missing required fields");
		}

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		try {
			if (action === "add" || action === "update") {
				const count = Number(strikes);
				if (!Number.isInteger(count) || count < 1 || count > 50) {
					return bad(res, "Strike threshold must be 1-50.");
				}
				const normalized = String(strikeAction || "").toLowerCase();
				if (!automod.MEMBER_ACTIONS.includes(normalized)) {
					return bad(
						res,
						`Unknown strike action. Use ${automod.MEMBER_ACTIONS.join(", ")}.`,
					);
				}
				let timeout = null;
				if (
					normalized === "timeout" &&
					duration !== undefined &&
					duration !== null &&
					duration !== ""
				) {
					timeout = parseDuration(duration);
					if (
						!Number.isInteger(timeout) ||
						timeout < 0 ||
						timeout > 2419200
					) {
						return bad(
							res,
							"Timeout duration must be 0-2419200 seconds or a duration like 1h 30m.",
						);
					}
				}

				await ensureConfig(db.prisma, guildId);
				const result = await db.prisma.automodStrikeConfig.upsert({
					where: { configId_strikes: { configId: guildId, strikes: count } },
					create: {
						configId: guildId,
						strikes: count,
						action: normalized,
						duration: timeout,
					},
					update: {
						action: normalized,
						duration: timeout,
					},
				});
				return res.json({ ok: true, strikeConfig: result });
			} else if (action === "remove") {
				const count = Number(strikes);
				if (!Number.isInteger(count) || count < 1 || count > 50) {
					return bad(res, "Strike threshold must be 1-50.");
				}
				await db.prisma.automodStrikeConfig.deleteMany({
					where: { configId: guildId, strikes: count },
				});
				return res.json({ ok: true });
			} else {
				return bad(res, "invalid action");
			}
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
