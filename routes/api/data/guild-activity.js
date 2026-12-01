const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const {
	getActivitySummary,
	getActivitySeries,
	getChannelBreakdown,
	getLiveVoiceSessions,
} = require("../../../lib/activity");

function withNames(client, guildId, rows) {
	const guild = client?.guilds?.cache?.get(guildId);
	return rows.map((row) => {
		const member = guild?.members?.cache?.get(row.userId);
		return {
			...row,
			name: member?.displayName || member?.user?.username || null,
		};
	});
}

module.exports = {
	path: "/api/data/guild-activity",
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
			const summary = await getActivitySummary(
				db.prisma,
				guildId,
				req.query.days,
			);
			const [channelsMessages, channelsVoice, series, live] =
				await Promise.all([
					getChannelBreakdown(db.prisma, guildId, {
						kind: "messages",
					}),
					getChannelBreakdown(db.prisma, guildId, { kind: "voice" }),
					getActivitySeries(db.prisma, guildId, {
						range: req.query.range,
						channelId: req.query.channelId || null,
						userId: req.query.userId || null,
					}),
					getLiveVoiceSessions(db.prisma, guildId),
				]);
			const client = req.app?.locals?.client;
			const liveVoiceSessions = live.map((session) => {
				const guild = client?.guilds?.cache?.get(guildId);
				const member = guild?.members?.cache?.get(session.userId);
				const channel = guild?.channels?.cache?.get(session.channelId);
				return {
					userId: session.userId,
					channelId: session.channelId,
					startedAt: session.startedAt,
					name:
						member?.displayName ||
						member?.user?.username ||
						null,
					channelName: channel?.name || null,
				};
			});
			return res.json({
				ok: true,
				...summary,
				topMessages: withNames(client, guildId, summary.topMessages),
				topVoice: withNames(client, guildId, summary.topVoice),
				channelsMessages,
				channelsVoice,
				series,
				liveVoiceSessions,
			});
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
