// AI-assisted: shared automod mod-log writer used by message and join checks.
const { MessageFlags } = require("discord.js");
const { getLogger } = require("./logger");
const { formatDurationShort } = require("./duration");
const { renderGuildThemeMessage } = require("./themes");

const log = getLogger("Automod");

// Resolves where a trigger should be logged. A filter/regex can opt out
// entirely (logDisabled) or point at its own channel; otherwise the server's
// default automod log channel is used.
function resolveLogChannelId(cfg, filter) {
	if (!filter) return cfg?.logChannelId || null;
	if (filter.logDisabled) return null;
	return filter.logChannelId || cfg?.logChannelId || null;
}

async function sendAutomodLog(guild, cfg, message, trigger, result, strikeInfo) {
	const logChannelId = resolveLogChannelId(
		cfg,
		trigger?.filter || trigger?.regex,
	);
	if (!logChannelId) return;

	try {
		const channel = await guild.channels.fetch(logChannelId).catch(() => null);
		if (!channel?.isTextBased()) return;

		const prisma = guild.client?.db?.prisma;
		const theme = (key, vars) =>
			renderGuildThemeMessage(prisma, guild.id, key, vars);
		const actions = result.actions?.length
			? result.actions.join(", ")
			: "none";
		const timeoutNote =
			result.duration && result.actions?.includes("timeout")
				? ` (timeout ${formatDurationShort(result.duration)})`
				: "";
		const maxStrikes = Number(cfg.maxStrikes) || 5;
		const strikeLine = strikeInfo
			? (await theme("automodLogStrike", {
					strikes: strikeInfo.strikes,
					max: maxStrikes,
					escalation: strikeInfo.escalation
						? await theme("automodLogEscalation", {
								action: strikeInfo.escalation.action,
							})
						: "",
				}))
			: "";
		const content = String(message.content || "").slice(0, 1200) || "(no text)";
		const detectionLine = trigger.detail
			? `\nDetection: ${trigger.detail.name}${trigger.detail.source === "link" ? " (linked image)" : ""} - ${trigger.detail.percent}% confidence (threshold ${trigger.detail.threshold}%)`
			: "";

		const lines = [
			await theme("automodLogTriggered", { type: trigger.type }),
			await theme("automodLogMember", {
				tag: message.author.tag,
				id: message.author.id,
			}),
		];
		if (message.channelId) {
			lines.push(
				await theme("automodLogChannel", { channel: message.channelId }),
			);
		}
		lines.push(await theme("automodLogActions", { actions: actions + timeoutNote }));
		if (result.deleted !== undefined) {
			lines.push(
				await theme("automodLogDeleted", {
					yesno: result.deleted ? "yes" : "no",
					strike: strikeLine,
				}),
			);
		} else if (strikeLine) {
			lines.push(strikeLine.replace(/^\n/, ""));
		}
		lines.push(
			await theme("automodLogMessage", {
				message: content,
				detection: detectionLine,
			}),
		);

		await channel.send({
			content: lines.join("\n"),
			allowedMentions: { parse: [] },
			flags: MessageFlags.SuppressEmbeds,
		});
	} catch (err) {
		log.warn(`Automod log failed in ${guild.id}: ${err.message}`);
	}
}

module.exports = { sendAutomodLog, resolveLogChannelId };
