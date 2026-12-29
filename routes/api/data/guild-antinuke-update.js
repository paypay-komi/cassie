const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { normalizeUserIds } = require("../../../lib/securityConfig");

module.exports = {
	path: "/api/data/guild-antinuke-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, config, admins, whitelisted } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const data = {};
			if (config?.enabled !== undefined) data.enabled = !!config.enabled;
			if (admins !== undefined || whitelisted !== undefined) {
				const existing = await db.prisma.antinukeConfig.findUnique({ where: { guildId } });
				for (const [key, list] of [["admins", admins], ["whitelisted", whitelisted]]) {
					if (list === undefined) continue;
					const parsed = normalizeUserIds(list, existing?.[key] || []);
					if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });
					data[key] = parsed.ids;
				}
			}

			const result = await db.prisma.antinukeConfig.upsert({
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
