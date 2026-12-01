const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");

const CHANNEL_RE = /^\d{17,20}$/;

module.exports = {
	path: "/api/data/guild-birthday-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}
		const { guildId, config } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}
		if (!config || typeof config !== "object") {
			return res.status(400).json({ ok: false, error: "missing config" });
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
			const data = {};
			if (config.enabled !== undefined) data.enabled = Boolean(config.enabled);
			if (config.ping !== undefined) data.ping = Boolean(config.ping);
			if (config.dm !== undefined) data.dm = Boolean(config.dm);
			if (config.hour !== undefined) {
				data.hour = Math.min(
					23,
					Math.max(0, Number.parseInt(config.hour, 10) || 0),
				);
			}
			if (config.channelId !== undefined) {
				if (
					config.channelId !== null &&
					!CHANNEL_RE.test(String(config.channelId))
				) {
					return res.status(400).json({ ok: false, error: "invalid channel" });
				}
				data.channelId = config.channelId || null;
			}
			if (config.message !== undefined) {
				data.message =
					config.message === null
						? null
						: String(config.message).slice(0, 1000) || null;
			}

			const result = await db.prisma.birthdayConfig.upsert({
				where: { guildId },
				create: { guildId, ...data },
				update: data,
			});

			return res.json({ ok: true, config: result });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
