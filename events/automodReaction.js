// AI-assisted: banned-reactions automod filter. When a member reacts with an
// emoji on the filter's blacklist, the reaction is removed and the configured
// punishments/log/notice run just like other automod filters.
const { Events } = require("discord.js");
const automation = require("../lib/automation");
const automod = require("../lib/automod");
const { sendAutomodLog } = require("../lib/automodLog");
const { sendAutomodNotice } = require("../lib/automodNotice");
const { getLogger } = require("../lib/logger");

const log = getLogger("Automod");

function emojiLabel(emoji) {
	if (!emoji) return "unknown";
	if (emoji.id) {
		return `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`;
	}
	return emoji.name || "unknown";
}

module.exports = {
	name: Events.MessageReactionAdd,
	description: "Runs the banned-reactions automod filter",

	async execute(client, reaction, user) {
		if (!reaction || !user || user.bot) return;

		const message = reaction.message?.partial
			? await reaction.message.fetch().catch(() => null)
			: reaction.message;
		if (!message?.guild || !message.guildId) return;

		const member =
			message.guild.members.cache.get(user.id) ||
			(await message.guild.members.fetch(user.id).catch(() => null));
		if (!member) return;

		const cfg = await automation.getAutomodConfig(
			client.db.prisma,
			message.guild.id,
		);
		if (!cfg?.enabled) return;
		if (automation.isAutomodIgnoredMember(member, message.guild)) return;

		const filter = automation.getFilter(cfg, "reactions");
		if (!filter?.enabled) return;

		const roleIds = member.roles?.cache ? [...member.roles.cache.keys()] : [];
		if (
			automation.isAutomodExempt(cfg, user.id, message.channelId, roleIds)
		) {
			return;
		}

		const override = automod.resolveRoleOverride(
			cfg.roleOverrides || [],
			"reactions",
			roleIds,
		);
		if (override.skip) return;

		const matched = automod.matchesBannedReaction(
			reaction.emoji,
			filter.blacklisted,
		);
		if (!matched) return;

		const strikeInfo = await automation.recordAutomodStrike(
			client.db.prisma,
			cfg,
			message.guild.id,
			user.id,
		);

		const result = await automation.applyAutomodPunishments(
			client,
			message.guild,
			member,
			cfg,
			"reactions",
			{
				escalation: strikeInfo?.escalation,
				reason: "Automod: reactions",
				channelId: message.channelId,
			},
		);

		const removeReaction = automod.getEffectiveDeleteMessage(cfg, filter);
		result.deleted = removeReaction;

		const label = emojiLabel(reaction.emoji);
		const pseudoMessage = {
			content: `Reacted with ${label} on a message`,
			author: user,
			member,
			id: message.id,
			guild: message.guild,
			guildId: message.guildId,
			channel: message.channel,
			channelId: message.channelId,
		};
		const trigger = { type: "reactions", filter, detail: null };

		await sendAutomodLog(
			message.guild,
			cfg,
			pseudoMessage,
			trigger,
			result,
			strikeInfo,
		);

		if (removeReaction) {
			await reaction.users.remove(user.id).catch((err) => {
				log.warn(
					`Automod reaction remove failed in ${message.guild.id}: ${err.message}`,
				);
			});
		}

		await sendAutomodNotice(pseudoMessage, filter, "reactions", {
			deleted: removeReaction,
		});

		log.info(
			`Automod reactions in ${message.guild.name}: ${user.tag} ` +
				`(${result.actions.join(", ") || "reaction removed"})`,
		);
	},
};
