const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { normalizeUserIds } = require("../../../lib/securityConfig");

module.exports = {
	path: "/api/data/guild-antiraid-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, config, whitelisted } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const data = {};
			if (config?.enabled !== undefined) data.enabled = !!config.enabled;
			if (config?.lockdown !== undefined) data.lockdown = !!config.lockdown;
			if (whitelisted !== undefined) {
				const existing = await db.prisma.antiraidConfig.findUnique({ where: { guildId } });
				const parsed = normalizeUserIds(whitelisted, existing?.whitelisted || []);
				if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });
				data.whitelisted = parsed.ids;
			}

			if (config?.lockdown !== undefined) {
				const client = req.app?.locals?.client;
				if (!client) {
					return res.status(500).json({ ok: false, error: "client not available" });
				}
				const guild =
					client.guilds.cache.get(guildId) ||
					(await client.guilds.fetch(guildId).catch(() => null));
				if (!guild) {
					return res.status(404).json({ ok: false, error: "guild not available" });
				}

				const permissions = data.lockdown
					? guild.roles.everyone.permissions.remove(PermissionsBitField.Flags.SendMessages)
					: guild.roles.everyone.permissions.add(PermissionsBitField.Flags.SendMessages);

				const updated = await guild.roles.everyone
					.setPermissions(permissions, "Antiraid lockdown")
					.then(() => true)
					.catch(() => false);
				if (!updated) {
					return res.status(500).json({ ok: false, error: "failed to update @everyone permissions" });
				}
			}

			const result = await db.prisma.antiraidConfig.upsert({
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
