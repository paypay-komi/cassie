const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { parseDuration } = require("../../../lib/duration");
const { isBlank, parsePositiveInt, parseWindow } = require("../../../lib/securityConfig");

const MODULE_TYPES = new Set(["ban", "channel", "role"]);

module.exports = {
	path: "/api/data/guild-antinuke-module",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, type, enabled, punishment, punishmentDuration, logChannelId, threshold, window } = req.body || {};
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
			if (punishment !== undefined) data.punishment = punishment;
			if (punishmentDuration !== undefined) {
				if (isBlank(punishmentDuration)) {
					data.punishmentDuration = null;
				} else {
					const duration = parseDuration(punishmentDuration);
					if (
						!Number.isInteger(duration) ||
						duration < 1 ||
						duration > 2419200
					) {
						return res.status(400).json({
							ok: false,
							error:
								"Timeout duration must be 1-2419200 seconds or a duration like 1h 30m.",
						});
					}
					data.punishmentDuration = duration;
				}
			}
			if (logChannelId !== undefined) data.logChannelId = logChannelId || null;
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

			// The module row has a FK to the antinuke config, so make sure the
			// parent exists even when the master switch has never been toggled.
			await db.prisma.antinukeConfig.upsert({
				where: { guildId },
				create: { guildId },
				update: {},
			});

			const result = await db.prisma.antinukeModule.upsert({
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
