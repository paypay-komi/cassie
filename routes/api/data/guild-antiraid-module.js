const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { parseDuration } = require("../../../lib/duration");

const MODULE_TYPES = new Set(["age", "massjoin", "username"]);

module.exports = {
	path: "/api/data/guild-antiraid-module",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, type, enabled, action, threshold, window, maxAgeDays, usernamePatterns } = req.body || {};
		if (!guildId || !type) {
			return res.status(400).json({ ok: false, error: "missing guildId or type" });
		}
		if (!MODULE_TYPES.has(type)) {
			return res.status(400).json({ ok: false, error: "unsupported module type" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const data = {};
			if (enabled !== undefined) data.enabled = !!enabled;
			if (action !== undefined) data.action = action;
			if (threshold !== undefined) data.threshold = Number(threshold);
			if (window !== undefined) {
				const seconds = parseDuration(window);
				if (seconds === null || seconds < 1 || seconds > 604800) {
					return res.status(400).json({
						ok: false,
						error: "Window must be seconds or a duration like 30s, 5m.",
					});
				}
				data.window = seconds;
			}
			if (maxAgeDays !== undefined) data.maxAgeDays = Number(maxAgeDays);
			if (usernamePatterns !== undefined) data.usernamePatterns = Array.isArray(usernamePatterns) ? usernamePatterns : [];

			// The module row has a FK to the antiraid config, so make sure the
			// parent exists even when the master switch has never been toggled.
			await db.prisma.antiraidConfig.upsert({
				where: { guildId },
				create: { guildId },
				update: {},
			});

			const result = await db.prisma.antiraidModule.upsert({
				where: { configId_type: { configId: guildId, type } },
				create: { configId: guildId, type, ...data },
				update: data,
			});

			return res.json({ ok: true, module: result });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
