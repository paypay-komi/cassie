const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { ensureConfig } = require("../../../lib/automod");

const ID_RE = /^\d{17,20}$/;

module.exports = {
	path: "/api/data/guild-automod-inactivity-exemption",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, action, targetId, targetType } = req.body || {};
		if (!guildId || !action) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}
		if (!["add", "remove"].includes(action)) {
			return res.status(400).json({ ok: false, error: "invalid action" });
		}

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		if (!targetId || !ID_RE.test(String(targetId))) {
			return res.status(400).json({ ok: false, error: "invalid target" });
		}
		const type = String(targetType || "").toLowerCase();
		if (!["role", "user"].includes(type)) {
			return res.status(400).json({ ok: false, error: "invalid target type" });
		}

		try {
			await ensureConfig(db.prisma, guildId);
			// Make sure the inactivity config row exists before the FK insert.
			await db.prisma.automodInactivityConfig.upsert({
				where: { guildId },
				create: { guildId },
				update: {},
			});

			if (action === "add") {
				const result = await db.prisma.automodInactivityExemption.upsert({
					where: {
						guildId_targetId_targetType: {
							guildId,
							targetId: String(targetId),
							targetType: type,
						},
					},
					create: { guildId, targetId: String(targetId), targetType: type },
					update: {},
				});
				return res.json({ ok: true, exemption: result });
			}

			await db.prisma.automodInactivityExemption.deleteMany({
				where: { guildId, targetId: String(targetId), targetType: type },
			});
			return res.json({ ok: true });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
