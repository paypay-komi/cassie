const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { findCommandNode, getAllCommandIds } = require("../../../lib/commandResolver");

const TARGETS = {
	channel: { model: "guildChannelCommandAccess", key: "channelId", set: "setChannelAccess" },
	role: { model: "guildRoleCommandAccess", key: "roleId", set: "setRoleAccess" },
	user: { model: "guildUserCommandAccess", key: "userId", set: "setUserAccess" },
};

module.exports = {
	path: "/api/data/guild-overrides",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, type, targetId, commandId, allowed, all } = req.body || {};
		const bulk = all === true;

		if (!guildId || !type || !targetId || (!commandId && !bulk)) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		if (typeof type !== "string" || !Object.hasOwn(TARGETS, type)) {
			return res.status(400).json({ ok: false, error: "invalid type" });
		}
		if (typeof targetId !== "string" || !/^\d{17,20}$/.test(targetId)) {
			return res.status(400).json({ ok: false, error: "invalid targetId" });
		}
		const target = TARGETS[type];

		try {
			const client = req.app?.locals?.client;
			if (!client?.textCommands) {
				return res.status(503).json({ ok: false, error: "commands not available" });
			}

			// Mirrors `manage enable|disable <type> <target> all`: replace every override for the target.
			if (bulk) {
				if (typeof allowed !== "boolean") {
					return res.status(400).json({ ok: false, error: "allowed must be a boolean" });
				}
				const table = db.prisma[target.model];
				// A few commands share an ID, which would violate the unique constraint.
			const allIds = [...new Set(getAllCommandIds(client))];
				await db.prisma.$transaction([
					table.deleteMany({ where: { guildId, [target.key]: targetId } }),
					table.createMany({
						data: allIds.map((id) => ({
							guildId,
							[target.key]: targetId,
							commandId: id,
							allowed,
						})),
					}),
				]);
				return res.json({ ok: true, count: allIds.length });
			}

			if (typeof commandId !== "string" || !findCommandNode(client, commandId)) {
				return res.status(400).json({ ok: false, error: "unknown commandId" });
			}

			await db.commandAccess[target.set](guildId, targetId, commandId, !!allowed);
			return res.json({ ok: true });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
