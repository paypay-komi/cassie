const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { parseDuration } = require("../../../lib/duration");

// Same actions the `mod escalation` command accepts.
const ACTIONS = ["timeout", "kick", "jail", "softban", "hardban", "ban"];

module.exports = {
	path: "/api/data/guild-warn-punishments",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, action, threshold, punishAction, duration } = req.body || {};
		if (!guildId || !action) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			if (action === "add" || action === "update") {
				if (threshold === undefined || !punishAction) {
					return res.status(400).json({ ok: false, error: "missing threshold or action" });
				}
				const count = Number(threshold);
				if (!Number.isInteger(count) || count < 1 || count > 2147483647) {
					return res.status(400).json({ ok: false, error: "Warn count must be a whole number of at least 1." });
				}
				if (!ACTIONS.includes(punishAction)) {
					return res.status(400).json({ ok: false, error: `Valid actions: ${ACTIONS.join(", ")}` });
				}
				let parsedDuration;
				if (duration !== undefined) {
					if (duration === null || duration === "") {
						parsedDuration = null;
					} else {
						parsedDuration = parseDuration(duration);
						if (
							!Number.isInteger(parsedDuration) ||
							parsedDuration < 0 ||
							parsedDuration > 2419200
						) {
							return res.status(400).json({
								ok: false,
								error:
									"Timeout duration must be 1-2419200 seconds or a duration like 1h 30m.",
							});
						}
					}
				}
				if (punishAction === "timeout" && !(parsedDuration > 0)) {
					return res.status(400).json({ ok: false, error: "Timeout punishments need a duration, such as 1h." });
				}
				const result = await db.prisma.warnPunishment.upsert({
					where: { guildId_threshold: { guildId, threshold: Number(threshold) } },
					create: {
						guildId,
						threshold: Number(threshold),
						action: punishAction,
						duration: duration !== undefined ? parsedDuration : null,
					},
					update: {
						action: punishAction,
						duration: duration !== undefined ? parsedDuration : undefined,
					},
				});
				return res.json({ ok: true, punishment: result });
			} else if (action === "remove") {
				if (threshold === undefined) {
					return res.status(400).json({ ok: false, error: "missing threshold" });
				}
				await db.prisma.warnPunishment.delete({
					where: { guildId_threshold: { guildId, threshold: Number(threshold) } },
				});
				return res.json({ ok: true });
			} else {
				return res.status(400).json({ ok: false, error: "invalid action" });
			}
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
