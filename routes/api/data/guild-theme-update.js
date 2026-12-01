const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const {
	listThemeKeys,
	setGuildTheme,
	setGuildThemeMessage,
	setGuildThemeMessages,
	getGuildThemeMessages,
} = require("../../../lib/themes");

module.exports = {
	path: "/api/data/guild-theme-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, themePack, messages, key, value } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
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
			if (themePack !== undefined) {
				if (typeof themePack !== "string" || !themePack) {
					return res
						.status(400)
						.json({ ok: false, error: "invalid themePack" });
				}
				await setGuildTheme(db.prisma, guildId, themePack);
			}

			if (key !== undefined) {
				if (typeof key !== "string" || !listThemeKeys().includes(key)) {
					return res
						.status(400)
						.json({ ok: false, error: "invalid theme key" });
				}
				await setGuildThemeMessage(db.prisma, guildId, key, value);
			} else if (messages !== undefined) {
				if (!messages || typeof messages !== "object" || Array.isArray(messages)) {
					return res
						.status(400)
						.json({ ok: false, error: "invalid messages" });
				}
				await setGuildThemeMessages(db.prisma, guildId, messages);
			} else if (themePack === undefined) {
				return res.status(400).json({ ok: false, error: "no changes" });
			}

			const settings = await db.prisma.guildSettings.findUnique({
				where: { guildId },
				select: { themePack: true },
			});
			const overrides = await getGuildThemeMessages(db.prisma, guildId);
			return res.json({
				ok: true,
				themePack: settings?.themePack,
				overrides,
			});
		} catch (err) {
			if (
				err.message === "Unknown or private theme pack" ||
				err.message === "Unknown theme message key" ||
				err.message === "Theme message is too long"
			) {
				return res.status(400).json({ ok: false, error: err.message });
			}
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
