const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");

module.exports = {
	path: "/api/data/guild-starboard-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, emoji, config, action, newEmoji } = req.body || {};
		if (!guildId || !emoji) {
			return res.status(400).json({ ok: false, error: "missing guildId or emoji" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			if (action === "delete") {
				const board = await db.prisma.starboard.findUnique({
					where: { guildId_emoji: { guildId, emoji } },
				});
				if (board) {
					// StarboardEntry has no cascade, so clear entries first.
					await db.prisma.starboardEntry.deleteMany({ where: { starboardId: board.id } });
					await db.prisma.starboard.deleteMany({ where: { id: board.id } });
				}
				return res.json({ ok: true });
			}

			if (action === "rename") {
				if (!newEmoji) {
					return res.status(400).json({ ok: false, error: "missing newEmoji" });
				}
				const existing = await db.prisma.starboard.findUnique({
					where: { guildId_emoji: { guildId, emoji } },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "starboard not found" });
				}
				const result = await db.prisma.starboard.update({
					where: { guildId_emoji: { guildId, emoji } },
					data: { emoji: newEmoji },
				});
				return res.json({ ok: true, starboard: result });
			}

			if (!config || typeof config !== "object") {
				return res.status(400).json({ ok: false, error: "missing config" });
			}
			if (!config.channelId) {
				return res.status(400).json({ ok: false, error: "missing channelId" });
			}

			// Only write the fields provided; omitted ones keep their stored or default values.
			const data = { channelId: config.channelId };
			if (config.threshold !== undefined) {
				const raw = config.threshold;
				const threshold = typeof raw === "number" || (typeof raw === "string" && raw.trim()) ? Number(raw) : NaN;
				if (!Number.isInteger(threshold) || threshold < 1 || threshold > 2147483647) {
					return res.status(400).json({ ok: false, error: "Threshold must be a whole number of 1 or more." });
				}
				data.threshold = threshold;
			}
			for (const key of ["selfStar", "showAttachments", "showTimestamp", "jumpUrl"]) {
				if (config[key] !== undefined) data[key] = !!config[key];
			}
			if (config.color !== undefined) {
				const n = config.color === null || config.color === "" ? NaN : Number(config.color);
				data.color = Number.isFinite(n) ? n : null;
			}

			const create = { guildId, emoji, ...data };
			if (action === "create") {
				const existing = await db.prisma.starboard.findUnique({
					where: { guildId_emoji: { guildId, emoji } },
				});
				if (existing) {
					return res.status(409).json({ ok: false, error: "A starboard for that emoji already exists." });
				}
				try {
					const result = await db.prisma.starboard.create({ data: create });
					return res.json({ ok: true, starboard: result });
				} catch (err) {
					if (err?.code === "P2002") {
						return res.status(409).json({ ok: false, error: "A starboard for that emoji already exists." });
					}
					throw err;
				}
			}

			const result = await db.prisma.starboard.upsert({
				where: { guildId_emoji: { guildId, emoji } },
				create,
				update: data,
			});

			return res.json({ ok: true, starboard: result });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
