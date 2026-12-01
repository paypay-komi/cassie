const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const {
	DEFAULT_PACK_ID,
	getThemeDefaults,
	listPacks,
	getGuildThemeMessages,
} = require("../../../lib/themes");

module.exports = {
	path: "/api/data/guild-theme",
	method: "get",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const guildId = req.query.guildId;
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
			const settings = await db.prisma.guildSettings.findUnique({
				where: { guildId },
				select: { themePack: true },
			});
			const overrides = await getGuildThemeMessages(
				db.prisma,
				guildId,
			);

			return res.json({
				ok: true,
				themePack: settings?.themePack || DEFAULT_PACK_ID,
				packs: listPacks().map((pack) => ({
					id: pack.id,
					name: pack.name,
					description: pack.description,
				})),
				messages: getThemeDefaults(),
				overrides,
			});
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
