// AI-assisted: message automod now runs on MessageCreate, supports multiple
// punishments, optional message deletion, strike escalation, and mod-log output.
const { Events } = require("discord.js");
const automation = require("../lib/automation");
const automod = require("../lib/automod");
const goreDetection = require("../lib/goreDetection");
const { getLogger } = require("../lib/logger");

const log = getLogger("Automod");
const spamTracker = new Map();
const SPAM_STALE_MS = 5 * 60 * 1000;
const SPAM_SWEEP_EVERY = 500;
let spamSweepCount = 0;

function findTrigger(message, cfg, member) {
	const content = message.content || "";
	const roleIds = member?.roles?.cache ? [...member.roles.cache.keys()] : [];
	for (const type of automod.MESSAGE_FILTER_TYPES) {
		const filter = automation.getFilter(cfg, type);
		if (!filter?.enabled) continue;

		let triggered = false;
		if (type === "keyword") triggered = automod.testKeyword(content, filter);
		else if (type === "caps") triggered = automod.testCaps(content, filter);
		else if (type === "invites") triggered = automod.testInvites(content, filter);
		else if (type === "links") triggered = automod.testLinks(content, filter);
		else if (type === "massmention") {
			triggered = automod.testMassMention(content, filter);
		} else if (type === "mentions") {
			const mentionedRoleIds = message.mentions?.roles
				? [...message.mentions.roles.keys()]
				: [];
			triggered = automod.testRoleMention(
				content,
				filter,
				message.author.id,
				roleIds,
				mentionedRoleIds,
			);
		} else if (type === "spam") {
			if (++spamSweepCount >= SPAM_SWEEP_EVERY) {
				spamSweepCount = 0;
				const cutoff = Date.now() - SPAM_STALE_MS;
				for (const [key, entry] of spamTracker) {
					if (entry.firstAt < cutoff) spamTracker.delete(key);
				}
			}
			const key = `${message.guildId}:${message.channelId}:${message.author.id}`;
			const check = automod.checkSpamTracker(
				spamTracker.get(key),
				filter,
				message.id,
			);
			if (check.triggered) {
				spamTracker.delete(key);
				return { type, filter, messageIds: check.entry.ids };
			}
			spamTracker.set(key, check.entry);
		}

		if (triggered) return { type, filter };
	}

	for (const regex of cfg.regexes || []) {
		if (!regex?.enabled) continue;
		try {
			if (new RegExp(regex.pattern, "i").test(content)) {
				return { type: `regex:${regex.name}`, filter: null };
			}
		} catch {
			log.warn(`Invalid automod regex "${regex.name}" in ${message.guildId}`);
		}
	}

	return null;
}

async function findImageTrigger(message, cfg) {
	const filter = automation.getFilter(cfg, "gore");
	if (!filter?.enabled) return null;

	const detection = await goreDetection.scanMessage(message, filter);
	if (!detection) return null;

	return { type: "gore", filter, detail: detection };
}

async function sendAutomodLog(guild, cfg, message, trigger, result, strikeInfo) {
	if (!cfg.logChannelId) return;

	try {
		const channel = await guild.channels.fetch(cfg.logChannelId).catch(() => null);
		if (!channel?.isTextBased()) return;

		const actions = result.actions?.length
			? result.actions.join(", ")
			: "none";
		const timeoutNote =
			result.duration && result.actions?.includes("timeout")
				? ` (timeout ${result.duration}s)`
				: "";
		const maxStrikes = Number(cfg.maxStrikes) || 5;
		const strikeLine = strikeInfo
			? `\nStrikes: ${strikeInfo.strikes}/${maxStrikes}${
					strikeInfo.escalation
						? ` (escalation: ${strikeInfo.escalation.action})`
						: ""
				}`
			: "";
		const content = String(message.content || "").slice(0, 1200) || "(no text)";
		const detectionLine = trigger.detail
			? `\nDetection: ${trigger.detail.name}${trigger.detail.source === "link" ? " (linked image)" : ""} - ${trigger.detail.percent}% confidence (threshold ${trigger.detail.threshold}%)`
			: "";

		await channel.send({
			content:
				`Automod triggered: **${trigger.type}**\n` +
				`Member: ${message.author.tag} (<@${message.author.id}>)\n` +
				`Channel: <#${message.channelId}>\n` +
				`Actions: ${actions}${timeoutNote}\n` +
				`Delete message: ${result.deleted ? "yes" : "no"}${strikeLine}\n` +
				`Message: ${content}${detectionLine}`,
			allowedMentions: { parse: [] },
		});
	} catch (err) {
		log.warn(`Automod log failed in ${guild.id}: ${err.message}`);
	}
}

module.exports = {
	name: Events.MessageCreate,
	description: "Runs automod filters on incoming messages",

	async execute(client, message) {
		if (!message.guild || message.system || !message.author) return;
		if (message.author.id === client.user.id) return;
		if (message.webhookId || message.author.bot) return;

		const member =
			message.member ||
			(await message.guild.members.fetch(message.author.id).catch(() => null));
		if (!member) return;

		const cfg = await automation.getAutomodConfig(
			client.db.prisma,
			message.guild.id,
		);
		if (!cfg?.enabled) return;
		if (automation.isAutomodIgnoredMember(member, message.guild)) return;

		const roleIds = member.roles?.cache ? [...member.roles.cache.keys()] : [];
		if (
			automation.isAutomodExempt(
				cfg,
				message.author.id,
				message.channelId,
				roleIds,
			)
		)
			return;

		let trigger = findTrigger(message, cfg, member);
		if (!trigger) trigger = await findImageTrigger(message, cfg);
		if (!trigger) return;

		const strikeInfo = await automation.recordAutomodStrike(
			client.db.prisma,
			cfg,
			message.guild.id,
			message.author.id,
		);

		const deleteMessage = automod.getEffectiveDeleteMessage(
			cfg,
			trigger.filter,
		);
		const result = await automation.applyAutomodPunishments(
			client,
			message.guild,
			member,
			cfg,
			trigger.type,
			{
				escalation: strikeInfo?.escalation,
				reason: `Automod: ${trigger.type}`,
			},
		);
		result.deleted = deleteMessage;

		await sendAutomodLog(
			message.guild,
			cfg,
			message,
			trigger,
			result,
			strikeInfo,
		);

		if (deleteMessage) {
			const ids = trigger.messageIds?.length
				? trigger.messageIds
				: [message.id];
			for (const id of ids) {
				const target =
					id === message.id
						? message
						: await message.channel.messages.fetch(id).catch(() => null);
				if (!target) continue;
				await target.delete().catch((err) => {
					log.warn(`Automod delete failed for ${id}: ${err.message}`);
				});
			}
		}

		log.info(
			`Automod ${trigger.type} in ${message.guild.name}: ${message.author.tag} ` +
				`(${result.actions.join(", ") || "delete only"})`,
		);
	},
};
