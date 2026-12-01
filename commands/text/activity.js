const {
	getActivitySummary,
	getActivitySeries,
	getChannelBreakdown,
	getUserBreakdown,
	getUserChannelStat,
	getLiveVoiceSessions,
	getRecentVoiceSessions,
	normalizeRange,
	formatDuration,
} = require("../../lib/activity");
const {
	renderActivityChartPng,
	renderBarChartPng,
} = require("../../lib/activityChart");
const { AttachmentBuilder } = require("discord.js");

const SERIES_ALL = [
	{ key: "messages", label: "Messages", color: "#5865F2" },
	{ key: "voiceSeconds", label: "Voice time", color: "#57F287" },
];

function attachmentReply(message, buffers) {
	if (!buffers.length) {
		return message.reply("No data yet.");
	}
	return message.reply({
		files: buffers.map(
			(buffer, index) =>
				new AttachmentBuilder(buffer, { name: `activity-${index + 1}.png` }),
		),
		allowedMentions: { parse: [] },
	});
}

async function barForChannels(rows, kind, title) {
	const items = rows.slice(0, 10).map((row) => ({
		label: row.channelId,
		value: kind === "voice" ? row.voiceSeconds : row.messages,
	}));
	return renderBarChartPng(items, {
		title,
		color: kind === "voice" ? "#57F287" : "#5865F2",
		format: kind === "voice" ? formatDuration : undefined,
	});
}

module.exports = {
	commandId: "b7f3a2c1-4d5e-4f6a-9b8c-0d1e2f3a4b5c",
	name: "activity",
	aliases: ["stats", "active"],
	description: "Message and voice activity graphs for this server.",
	guildUse: true,
	category: {
		name: "Utility",
		emoji: "📊",
		description: "Utility and configuration commands.",
		order: 70,
	},

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guildId = message.guildId;
		const guild = message.guild;
		const sub = (args[0] || "server").toLowerCase();

		try {
			if (sub === "user") {
				const target = message.mentions.users.first();
				if (!target) {
					return message.reply("Usage: `activity user @user [channel]`");
				}
				const channel = message.mentions.channels.first();
				if (channel) {
					const stat = await getUserChannelStat(
						prisma,
						guildId,
						target.id,
						channel.id,
					);
					const png = await renderBarChartPng(
						[
							{ label: "Messages", value: stat?.messages || 0 },
							{ label: "Voice", value: stat?.voiceSeconds || 0 },
						],
						{
							title: `${target.username} in #${channel.name}`,
							color: "#5865F2",
							format: (v) => v.toLocaleString(),
						},
					);
					return attachmentReply(message, [png]);
				}

				const [byMessages, byVoice] = await Promise.all([
					getChannelBreakdown(prisma, guildId, {
						userId: target.id,
						kind: "messages",
					}),
					getChannelBreakdown(prisma, guildId, {
						userId: target.id,
						kind: "voice",
					}),
				]);
				const series = await getActivitySeries(prisma, guildId, {
					range: "7d",
					userId: target.id,
				});
				const line = await renderActivityChartPng(
					series.points,
					SERIES_ALL,
					{ title: `${target.username} — last 7 days` },
				);
				const msgBar = await barForChannels(
					byMessages,
					"messages",
					`${target.username} — messages by channel`,
				);
				const voiceBar = await barForChannels(
					byVoice,
					"voice",
					`${target.username} — voice by channel`,
				);
				return attachmentReply(message, [line, msgBar, voiceBar]);
			}

			if (sub === "channel") {
				const channel =
					message.mentions.channels.first() ||
					guild.channels.cache.get(args[1]);
				if (!channel) {
					return message.reply("Usage: `activity channel #channel`");
				}
				const [byMessages, byVoice] = await Promise.all([
					getUserBreakdown(prisma, guildId, {
						channelId: channel.id,
						kind: "messages",
					}),
					getUserBreakdown(prisma, guildId, {
						channelId: channel.id,
						kind: "voice",
					}),
				]);
				const series = await getActivitySeries(prisma, guildId, {
					range: "7d",
					channelId: channel.id,
				});
				const line = await renderActivityChartPng(
					series.points,
					SERIES_ALL,
					{ title: `#${channel.name} — last 7 days` },
				);
				const msgBar = await renderBarChartPng(
					byMessages.slice(0, 10).map((row) => ({
						label: row.userId,
						value: row.messages,
					})),
					{
						title: `#${channel.name} — top members by messages`,
						color: "#5865F2",
					},
				);
				const voiceBar = await renderBarChartPng(
					byVoice.slice(0, 10).map((row) => ({
						label: row.userId,
						value: row.voiceSeconds,
					})),
					{
						title: `#${channel.name} — top members by voice`,
						color: "#57F287",
						format: formatDuration,
					},
				);
				return attachmentReply(message, [line, msgBar, voiceBar]);
			}

			if (sub === "vc" || sub === "voice") {
				const mode = (args[1] || "").toLowerCase();

				if (mode === "live") {
					const sessions = await getLiveVoiceSessions(prisma, guildId);
					const now = Date.now();
					const png = await renderBarChartPng(
						sessions.map((session) => ({
							label: session.userId,
							value: Math.max(
								1,
								Math.floor(
									(now - new Date(session.startedAt).getTime()) /
										1000,
								),
							),
						})),
						{
							title: "Live voice time",
							color: "#FEE75C",
							format: formatDuration,
						},
					);
					return attachmentReply(message, [png]);
				}

				if (mode === "sessions") {
					const user = message.mentions.users.first();
					const sessions = await getRecentVoiceSessions(prisma, guildId, {
						userId: user?.id,
						limit: 12,
					});
					const png = await renderBarChartPng(
						sessions.map((session, index) => ({
							label: `${session.userId} #${index + 1}`,
							value: session.seconds || 0,
						})),
						{
							title: user
								? `${user.username} — recent voice sessions`
								: "Recent voice sessions",
							color: "#57F287",
							format: formatDuration,
						},
					);
					return attachmentReply(message, [png]);
				}

				const channels = await getChannelBreakdown(prisma, guildId, {
					kind: "voice",
				});
				const png = await barForChannels(
					channels,
					"voice",
					"Voice time by channel",
				);
				return attachmentReply(message, [png]);
			}

			if (sub === "messages") {
				const channels = await getChannelBreakdown(prisma, guildId, {
					kind: "messages",
				});
				const png = await barForChannels(
					channels,
					"messages",
					"Messages by channel",
				);
				return attachmentReply(message, [png]);
			}

			if (sub === "graph") {
				const range = normalizeRange(args[1] || "7d");
				const metric = ["messages", "voice", "both"].includes(args[2])
					? args[2]
					: "both";
				const channel = message.mentions.channels.first();
				const user = message.mentions.users.first();
				const series = await getActivitySeries(prisma, guildId, {
					range,
					channelId: channel?.id,
					userId: user?.id,
				});
				const chosen =
					metric === "both"
						? SERIES_ALL
						: SERIES_ALL.filter((s) =>
								metric === "voice"
									? s.key === "voiceSeconds"
									: s.key === metric,
							);
				const scope = user
					? ` — ${user.username}`
					: channel
						? ` — ${channel.name}`
						: "";
				const png = await renderActivityChartPng(series.points, chosen, {
					title: `Activity (${range})${scope}`,
				});
				return attachmentReply(message, [png]);
			}

			// Default: server summary
			const summary = await getActivitySummary(prisma, guildId, 7);
			const [channelsMsg, channelsVoice, series] = await Promise.all([
				getChannelBreakdown(prisma, guildId, { kind: "messages" }),
				getChannelBreakdown(prisma, guildId, { kind: "voice" }),
				getActivitySeries(prisma, guildId, { range: "7d" }),
			]);
			const line = await renderActivityChartPng(series.points, SERIES_ALL, {
				title: "Server activity — last 7 days",
			});
			const chMsg = await barForChannels(
				channelsMsg,
				"messages",
				"Messages by channel",
			);
			const chVoice = await barForChannels(
				channelsVoice,
				"voice",
				"Voice by channel",
			);
			const topMsg = await renderBarChartPng(
				summary.topMessages.slice(0, 10).map((row) => ({
					label: row.userId,
					value: row.messages,
				})),
				{ title: "Top members — messages", color: "#5865F2" },
			);
			const topVoice = await renderBarChartPng(
				summary.topVoice.slice(0, 10).map((row) => ({
					label: row.userId,
					value: row.voiceSeconds,
				})),
				{
					title: "Top members — voice",
					color: "#57F287",
					format: formatDuration,
				},
			);
			return attachmentReply(message, [line, chMsg, chVoice, topMsg, topVoice]);
		} catch (err) {
			return message.reply(`Failed to load activity: ${err.message}`);
		}
	},
};
