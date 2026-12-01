const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");
const moderation = require("../../../lib/moderation");

module.exports = {

commandId: "d9e1cc01-fc36-4817-a21d-9fe828bbcaf4",
	name: "unjail",
	parent: "mod",
	description: "Release a member from jail",
	usage: "mod unjail <@user> [reason]",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ModerateMembers],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;

		const target = message.mentions.members.first();
		if (!target) return message.reply(buildMessage("Mention a member to unjail."));

		const reason = args.slice(1).join(" ") || "No reason provided";

		const cfg = await prisma.jailConfig.findUnique({ where: { guildId: guild.id } });
		const hasJailRole = cfg?.roleId ? target.roles.cache.has(cfg.roleId) : false;
		const snapshot = await prisma.jailRoleSnapshot.findUnique({
			where: { guildId_userId: { guildId: guild.id, userId: target.id } },
		});
		if (!hasJailRole && !snapshot?.roleIds?.length) {
			return message.reply(buildMessage("That member is not jailed."));
		}

		const result = await moderation.unjailMember(message.client, guild, target, {
			reason,
			moderatorId: message.author.id,
		});

		const text = await renderGuildThemeMessage(
			prisma,
			guild.id,
			"modCaseAction",
			{
				emoji: "\u{1F513}",
				target: `${userMention(target.id)}`,
				action: "unjailed",
				case: result.case.caseNumber,
			},
		);
		return message.reply(buildMessage(text, 0x57f287));
	},
};