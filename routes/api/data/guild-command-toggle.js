const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { findCommandNode, getAllCommandIds } = require("../../../lib/commandResolver");
const { getLogger } = require("../../../lib/logger");
const log = getLogger("GuildCmdToggle");

module.exports = {
	path: "/api/data/guild-command-toggle",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, commandId, disabled, all } = req.body || {};
		const bulk = all === true;
		if (!guildId || (!commandId && !bulk)) {
			return res.status(400).json({ ok: false, error: "missing guildId or commandId" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const client = req.app?.locals?.client;
			if (!client?.textCommands) {
				return res.status(503).json({ ok: false, error: "commands not available" });
			}

			// Mirrors `manage disable guild all` and `manage enable guild all`.
			if (bulk) {
				if (typeof disabled !== "boolean") {
					return res.status(400).json({ ok: false, error: "disabled must be a boolean" });
				}
				if (disabled) {
					const allIds = getAllCommandIds(client);
					await db.prisma.guildDisabledCommand.createMany({
						data: allIds.map((id) => ({ guildId, commandId: id })),
						skipDuplicates: true,
					});
				} else {
					await db.prisma.guildDisabledCommand.deleteMany({ where: { guildId } });
				}
				log.info(`guild=${guildId} cmd=all disabled=${disabled}`);
				return res.json({ ok: true, extra: [] });
			}

			if (typeof commandId !== "string" || !findCommandNode(client, commandId)) {
				return res.status(400).json({ ok: false, error: "unknown commandId" });
			}

			// Only this command changes; subcommands inherit restrictions at runtime.
			await db.commandAccess.setGuildDisabled(guildId, commandId, !!disabled);

			log.info(`guild=${guildId} cmd=${commandId} disabled=${!!disabled}`);
			return res.json({ ok: true, extra: [] });
		} catch (err) {
			log.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
