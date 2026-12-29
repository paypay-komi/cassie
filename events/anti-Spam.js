// AI-assisted: per-guild crosschannel automod filter. The original tracker and bonk
// behavior were kept, but configuration now comes from the automod database.
const { Events, userMention, channelMention } = require("discord.js");
const { Buffer } = require("node:buffer");
const automation = require("../lib/automation");
const automod = require("../lib/automod");
const crosschannel = require("../lib/crosschannel");
const { resolveLogChannelId } = require("../lib/automodLog");
const { sendAutomodNotice } = require("../lib/automodNotice");
const { getLogger } = require("../lib/logger");

const log = getLogger("anti Spam");

const MAX_LOG_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const TRACKER_STALE_MS = 15 * 60 * 1000;
const TRACKER_SWEEP_EVERY = 500;
const CONFIG_CACHE_TTL_MS = 10 * 1000;

/**
 * Maps "guildId:userId" to their cross-channel spam data.
 *
 * @type {Map<string, import("../lib/crosschannel").TrackerEntry>}
 */
const delayMap = new Map();
const configCache = new Map();
let trackerSweepCount = 0;

async function getConfig(client, guildId) {
	const now = Date.now();
	const cached = configCache.get(guildId);
	if (cached && cached.expiresAt > now) return cached.cfg;

	const cfg = await automation.getAutomodConfig(client.db.prisma, guildId);
	configCache.set(guildId, { cfg, expiresAt: now + CONFIG_CACHE_TTL_MS });
	return cfg;
}

async function getLogChannel(guild, channelId) {
	if (!channelId) return null;
	try {
		const channel = await guild.channels.fetch(channelId);
		return channel?.isTextBased() ? channel : null;
	} catch {
		log.warn(
			`mod channel ${channelId} can not be fetched in server: ${guild.id}; deleted messages will still be removed`,
		);
		return null;
	}
}

async function downloadAttachments(message) {
	const files = [];
	let totalAttachmentBytes = 0;

	for (const attachment of [...message.attachments.values()].slice(
		0,
		MAX_LOG_ATTACHMENTS,
	)) {
		if (
			attachment.size > MAX_ATTACHMENT_BYTES ||
			totalAttachmentBytes + attachment.size > MAX_TOTAL_ATTACHMENT_BYTES
		)
			continue;
		try {
			const res = await fetch(attachment.url);
			if (!res.ok) continue;
			const buffer = Buffer.from(await res.arrayBuffer());
			totalAttachmentBytes += buffer.length;
			files.push({
				attachment: buffer,
				name: attachment.name ?? "attachment",
			});
		} catch (e) {
			log.warn(`Failed to download attachment for ${message.id}:`, e);
		}
	}

	return files;
}

async function deleteTrackedMessages({
	guild,
	logChannel,
	offender,
	trackedMessages,
	settings,
	action,
}) {
	for (const { channelId, messageId } of trackedMessages) {
		const currentChannel = await guild.channels
			.fetch(channelId)
			.catch(() => null);
		if (
			!currentChannel ||
			!currentChannel.isTextBased() ||
			!currentChannel.messages
		) {
			log.warn(
				`failed to delete message: channel ${channelId} not found in server: ${guild.id}`,
			);
			continue;
		}

		const currentMessage = await currentChannel.messages
			.fetch(messageId)
			.catch(() => null);
		if (!currentMessage) continue;

		if (logChannel) {
			const files = settings.logAttachments
				? await downloadAttachments(currentMessage)
				: [];
			const content = String(currentMessage.content || "").slice(0, 1500);
			const channelName = currentChannel.name
				? `#${currentChannel.name}`
				: channelId;
			await logChannel
				.send({
					content: `Deleted cross-channel spam message from ${offender.tag} in ${channelName} (${action || "deleted"})\ncontent: ${content || "(no text)"}\nauthor: ${userMention(offender.id)} (${offender.displayName})`,
					files,
					allowedMentions: { parse: [] },
				})
				.catch((e) => {
					log.error(`Failed to log deleted message ${messageId}:`, e);
				});
		}

		await currentMessage
			.delete()
			.then(() => {
				log.debug(`Deleted spam message ${messageId}`);
			})
			.catch((e) => {
				log.error(`Failed deleting ${messageId}:`, e);
			});
	}
}

async function addOffenderRole(guild, member, roleId, action, offenderTag) {
	if (!roleId || ["ban", "kick"].includes(action)) return false;
	const role = await guild.roles.fetch(roleId).catch(() => null);
	const me = guild.members.me;
	if (!role || !me || role.position >= me.roles.highest.position) {
		log.warn(
			`Can not add offender role ${roleId} to ${offenderTag}; role is missing or above the bot`,
		);
		return false;
	}

	try {
		await member.roles.add(role, "Cross-channel spam detected");
		log.info(`Added cross-channel spam role to ${offenderTag}`);
		return true;
	} catch (e) {
		log.error(`Failed adding cross-channel spam role to ${offenderTag}:`, e);
		return false;
	}
}

module.exports = {
	name: Events.MessageCreate,
	description:
		"Applies the per-guild crosschannel automod filter to rapid channel hopping",

	/**
	 * @param {import("discord.js").Client} client
	 * @param {import("discord.js").Message} message
	 */
	async execute(client, message) {
		if (!message.guild || message.system || !message.author) return;
		if (message.author.id === client.user.id) return;
		if (message.webhookId || message.author.bot) return;

		const member =
			message.member ||
			(await message.guild.members.fetch(message.author.id).catch(() => null));
		if (!member) return;

		const cfg = await getConfig(client, message.guild.id).catch((e) => {
			log.error(`Failed loading automod config for ${message.guild.id}:`, e);
			return null;
		});
		if (!cfg || !cfg.enabled) return;

		const filter = automation.getFilter(cfg, crosschannel.FILTER_TYPE);
		if (!filter || !filter.enabled) return;
		const logChannelId = resolveLogChannelId(cfg, filter);

		if (automation.isAutomodIgnoredMember(member, message.guild)) return;

		const roleIds = [...member.roles.cache.keys()];
		if (
			automation.isAutomodExempt(
				cfg,
				message.author.id,
				message.channelId,
				roleIds,
			)
		)
			return;

		if (automod.resolveRoleOverride(cfg.roleOverrides || [], crosschannel.FILTER_TYPE, roleIds).skip) return;

		if (++trackerSweepCount >= TRACKER_SWEEP_EVERY) {
			trackerSweepCount = 0;
			crosschannel.pruneTracker(delayMap, Date.now(), TRACKER_STALE_MS);
		}

		const settings = crosschannel.getSettings(filter, cfg);
		const key = `${message.guildId}:${message.author.id}`;
		const current = delayMap.get(key);
		const result = crosschannel.advanceTracker(
			current,
			{ channelId: message.channelId, messageId: message.id },
			settings,
		);

		delayMap.set(key, result.entry);
		if (!result.triggered) return;

		const trackedMessages = result.messages || [];
		if (result.alreadyPunished) {
			if (settings.deleteMessage) {
				await deleteTrackedMessages({
					guild: message.guild,
					logChannel: await getLogChannel(
						message.guild,
						logChannelId,
					),
					offender: message.author,
					trackedMessages,
					settings,
					action: "already punished",
				});
			}
			return;
		}

		log.warn(
			`Cross-channel spam detected: ${message.author.tag} (${message.author.id}) in ${message.guild.id}`,
		);

		const logChannel = await getLogChannel(message.guild, logChannelId);
		const strikeInfo = await automation.recordAutomodStrike(
			client.db.prisma,
			cfg,
			message.guild.id,
			message.author.id,
		);
		const effectiveActions = automod.normalizeActions([
			...settings.punishments,
			...(strikeInfo?.escalation?.action
				? [strikeInfo.escalation.action]
				: []),
		]);
		const actionLabel =
			effectiveActions.join(" + ") ||
			(settings.deleteMessage ? "delete" : "none");
		const strikeNote = strikeInfo
			? `; strike ${strikeInfo.strikes}/${Number(cfg.maxStrikes) || 5}`
			: "";

		// AI-assisted: delete/log before banning so Discord does not remove the
		// evidence before the mod-log entry can be sent.
		if (settings.deleteMessage) {
			await deleteTrackedMessages({
				guild: message.guild,
				logChannel,
				offender: message.author,
				trackedMessages,
				settings,
				action: `${actionLabel}${strikeNote}`,
			});
		} else if (logChannel) {
			await logChannel
				.send({
					content:
						`Cross-channel spam detected from ${message.author.tag} (${userMention(message.author.id)}) ` +
						`in ${channelMention(message.channelId)} (${actionLabel}${strikeNote}); message deletion is disabled.`,
					allowedMentions: { parse: [] },
				})
				.catch((e) => {
					log.error(`Failed to log cross-channel detection:`, e);
				});
		}

		const resultActions = await automation.applyAutomodPunishments(
			client,
			message.guild,
			member,
			cfg,
			crosschannel.FILTER_TYPE,
			{
				escalation: strikeInfo?.escalation,
				reason: "Automod: crosschannel",
				channelId: message.channelId,
			},
		);
		const action = resultActions.primary;

		const roleAdded = await addOffenderRole(
			message.guild,
			member,
			settings.offenderRoleId,
			action,
			message.author.tag,
		);

		// A configured notice replaces the built-in bonk message.
		if (filter.notifyEnabled) {
			await sendAutomodNotice(message, filter, crosschannel.FILTER_TYPE, { deleted: settings.deleteMessage });
		} else if (resultActions.actions.length || settings.deleteMessage || roleAdded) {
			await message.channel
				.send({
					content: `${userMention(message.author.id)} you have been BONKED for spamming across channels. Mods have been notified. If this was a false alarm, a moderator can remove it.`,
					allowedMentions: { users: [message.author.id] },
				})
				.catch((e) => {
					log.error(`Failed to send bonk message:`, e);
				});
		}
	},
};
