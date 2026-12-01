const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");

module.exports = {
	path: "/api/data/guild-birthday",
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
			const client = req.app?.locals?.client;
			const config = await db.prisma.birthdayConfig.findUnique({
				where: { guildId },
			});

			const guild = client?.guilds?.cache?.get(guildId);
			let upcoming = [];
			if (guild) {
				const memberIds = new Set(guild.members.cache.keys());
				const rows = await db.prisma.userBirthday
					.findMany()
					.catch(() => []);
				const now = new Date();
				const today = Date.UTC(
					now.getUTCFullYear(),
					now.getUTCMonth(),
					now.getUTCDate(),
				);
				for (const b of rows) {
					if (!memberIds.has(b.userId)) continue;
					let next = Date.UTC(now.getUTCFullYear(), b.month - 1, b.day);
					if (next < today) {
						next = Date.UTC(now.getUTCFullYear() + 1, b.month - 1, b.day);
					}
					const days = Math.round((next - today) / 86400000);
					if (days <= 60) {
						const member = guild.members.cache.get(b.userId);
						upcoming.push({
							userId: b.userId,
							name: member?.displayName || b.userId,
							month: b.month,
							day: b.day,
							days,
						});
					}
				}
				upcoming.sort((a, b) => a.days - b.days);
			}

			return res.json({
				ok: true,
				config,
				upcoming: upcoming.slice(0, 50),
				total: upcoming.length,
			});
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
