const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");

const TARGET_TYPES = new Set(["channel", "role", "member"]);

function targetExists(guild, targetType, targetId) {
	if (targetType === "channel") return guild.channels.cache.has(targetId);
	if (targetType === "role") return guild.roles.cache.has(targetId);
	return guild.members.fetch(targetId).then(() => true).catch(() => false);
}

async function validateTarget(client, guildId, targetType, targetId) {
	if (!TARGET_TYPES.has(targetType)) return "invalid_type";
	if (!client) return "missing";

	const guild = client.guilds.cache.get(guildId);
	if (guild) {
		return (await targetExists(guild, targetType, targetId)) ? null : "missing";
	}

	if (client.shard) {
		const results = await client.shard.broadcastEval(
			(c, { id, type, targetId: target }) => {
				const g = c.guilds.cache.get(id);
				if (!g) return null;
				if (type === "channel") return g.channels.cache.has(target);
				if (type === "role") return g.roles.cache.has(target);
				return g.members.fetch(target).then(() => true).catch(() => false);
			},
			{ context: { id: guildId, type: targetType, targetId } },
		);
		return results.some((result) => result === true) ? null : "missing";
	}

	return "missing";
}

module.exports = {
	path: "/api/data/guild-starboard-ignore",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, emoji, action, targetId, targetType } = req.body || {};
		if (!guildId || !emoji || !action) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const starboard = await db.prisma.starboard.findUnique({
				where: { guildId_emoji: { guildId, emoji } },
			});
			if (!starboard) {
				return res.status(404).json({ ok: false, error: "starboard not found for this emoji" });
			}

			if (action === "add") {
				if (!targetId || !targetType) {
					return res.status(400).json({ ok: false, error: "missing targetId or targetType" });
				}
				const validation = await validateTarget(req.app?.locals?.client, guildId, targetType, targetId);
				if (validation === "invalid_type") {
					return res.status(400).json({ ok: false, error: "Invalid target type." });
				}
				if (validation === "missing") {
					return res.status(404).json({ ok: false, error: "Target not found in this server." });
				}
				const result = await db.prisma.starboardIgnore.upsert({
					where: { starboardId_targetId_targetType: { starboardId: starboard.id, targetId, targetType } },
					create: { starboardId: starboard.id, targetId, targetType },
					update: {},
				});
				return res.json({ ok: true, ignore: result });
			} else if (action === "remove") {
				if (!targetId || !targetType) {
					return res.status(400).json({ ok: false, error: "missing targetId or targetType" });
				}
				await db.prisma.starboardIgnore.delete({
					where: { starboardId_targetId_targetType: { starboardId: starboard.id, targetId, targetType } },
				});
				return res.json({ ok: true });
			} else {
				return res.status(400).json({ ok: false, error: "invalid action" });
			}
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
