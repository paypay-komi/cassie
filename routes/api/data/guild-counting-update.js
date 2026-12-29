const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { parseDuration } = require("../../../lib/duration");

module.exports = {
	path: "/api/data/guild-counting-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, config } = req.body;
		if (!guildId || !config) {
			return res.status(400).json({ ok: false, error: "missing guildId or config" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const allowed = [
				"enabled",
				"channelId",
				"resetOnFail",
				"deleteWrong",
				"allowDecimals",
				"allowMath",
				"allowText",
				"cooldownMs",
				"currentCount",
				"highScore",
				"ephemeralFail",
				"deleteOnFail",
				"showOnFail",
				"reactOnWrong",
				"reactOnCorrect",
				"failMsgDeleteSeconds",
			];
			const data = {};
			for (const key of allowed) {
				if (config[key] === undefined) continue;
				if (key === "failMsgDeleteSeconds") {
					const seconds = parseDuration(config[key]);
					if (seconds === null || seconds < 0 || seconds > 604800) {
						return res.status(400).json({
							ok: false,
							error:
								"Fail message delete must be seconds or a duration like 10s, 5m.",
						});
					}
					data[key] = seconds;
					continue;
				}
				if (key === "cooldownMs") {
					const raw = config[key];
					const ms = typeof raw === "number" || (typeof raw === "string" && raw.trim()) ? Number(raw) : NaN;
					if (!Number.isInteger(ms) || ms < 0 || ms > 60000) {
						return res.status(400).json({ ok: false, error: "Cooldown must be a whole number between 0 and 60000." });
					}
					data[key] = ms;
					continue;
				}
				if (key === "currentCount" || key === "highScore") {
					const raw = config[key];
					const text = typeof raw === "number" || typeof raw === "string" ? String(raw).trim() : "";
					// Stored as a signed 64-bit integer.
					if (!/^\d+$/.test(text) || BigInt(text) > 9223372036854775807n) {
						const label = key === "currentCount" ? "Current count" : "High score";
						return res.status(400).json({ ok: false, error: `${label} must be a whole number of 0 or more.` });
					}
					data[key] = BigInt(text);
					continue;
				}
				data[key] = config[key];
			}

			const updated = await db.prisma.countingConfig.upsert({
				where: { guildId },
				create: { guildId, currentCount: 0n, highScore: 0n, ...data },
				update: data,
			});

			return res.json({ ok: true, config: { ...updated, currentCount: updated.currentCount.toString(), highScore: updated.highScore.toString() } });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
