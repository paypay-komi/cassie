const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");

// Runs an inactivity engine method on whichever shard owns the guild.
async function invokeOnGuild(client, guildId, method, ...args) {
	if (!client?.inactivity) return { ok: false, error: "engine_unavailable" };
	if (!client.shard) {
		return client.inactivity[method](client, guildId, ...args);
	}
	const results = await client.shard.broadcastEval(
		(c, ctx) => {
			if (!c.inactivity || !c.guilds.cache.has(ctx.guildId)) return null;
			return c.inactivity[ctx.method](c, ctx.guildId, ...ctx.args);
		},
		{ context: { method, guildId, args } },
	);
	const found = (results || []).find((r) => r !== null && r !== undefined);
	return found ?? { ok: false, error: "guild_unavailable" };
}

module.exports = {
	path: "/api/data/guild-automod-inactivity-scan",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, action, userId } = req.body || {};
		if (!guildId || !action) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		const client = req.app?.locals?.client;
		try {
			if (action === "preview") {
				return res.json(await invokeOnGuild(client, guildId, "previewForGuild", {}));
			}
			if (action === "run") {
				return res.json(
					await invokeOnGuild(client, guildId, "runForGuild", { trigger: "manual" }),
				);
			}
			if (action === "release") {
				if (!userId) {
					return res.status(400).json({ ok: false, error: "missing userId" });
				}
				return res.json(
					await invokeOnGuild(client, guildId, "releaseForGuild", String(userId), {
						moderatorId: req.session.user.id,
					}),
				);
			}
			if (action === "history") {
				const scans = await db.prisma.inactivityScan.findMany({
					where: { guildId },
					orderBy: { startedAt: "desc" },
					take: 20,
				});
				return res.json({ ok: true, scans });
			}
			return res.status(400).json({ ok: false, error: "invalid action" });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
