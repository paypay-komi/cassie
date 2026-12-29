const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { DEFAULT_MAX_AGE_DAYS, parsePositiveInt, parseWindow } = require("../../../lib/securityConfig");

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
			if (threshold !== undefined) {
				const parsed = parsePositiveInt(threshold, "Threshold");
				if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });
				data.threshold = parsed.value;
			}
			if (window !== undefined) {
				const parsed = parseWindow(window);
				if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });
				data.window = parsed.value;
			}
			if (maxAgeDays !== undefined) {
				const parsed = parsePositiveInt(maxAgeDays, "Minimum account age");
				if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });
				data.maxAgeDays = parsed.value;
			}
			if (usernamePatterns !== undefined) data.usernamePatterns = Array.isArray(usernamePatterns) ? usernamePatterns : [];

			// The module row has a FK to the antiraid config, so make sure the
			// parent exists even when the master switch has never been toggled.
			await db.prisma.antiraidConfig.upsert({
				where: { guildId },
				create: { guildId },
				update: {},
			});

			// The age module does nothing without a stored minimum age.
			if (type === "age" && (data.enabled || data.maxAgeDays === null)) {
				const existing = await db.prisma.antiraidModule.findUnique({
					where: { configId_type: { configId: guildId, type } },
				});
				const enabledNext = data.enabled ?? existing?.enabled;
				const ageNext = data.maxAgeDays !== undefined ? data.maxAgeDays : existing?.maxAgeDays;
				if (enabledNext && !ageNext) data.maxAgeDays = DEFAULT_MAX_AGE_DAYS;
			}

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
