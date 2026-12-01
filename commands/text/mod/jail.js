const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");
const moderation = require("../../../lib/moderation");

module.exports = {

commandId: "3a791202-a7ca-43fd-9eb9-d37694314a41",
	name: "jail",
	parent: "mod",
	description: "Jail a member by assigning the jail role",
	usage: "mod jail <@user> [reason]",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ModerateMembers],

	async execute(message, args) {
		const client = message.client;
		const prisma = client.db.prisma;
		const guild = message.guild;

		const target = message.mentions.members.first();
		if (!target) return message.reply(buildMessage("Mention a member to jail."));
		if (target.id === message.author.id) return message.reply(buildMessage("You cannot jail yourself."));

		const cfg = await prisma.jailConfig.findUnique({ where: { guildId: guild.id } });
		if (!cfg?.roleId) return message.reply(buildMessage("No jail role configured. Run `mod roles jail <role>`."));
		if (target.roles.cache.has(cfg.roleId))
			return message.reply(buildMessage("That member is already jailed."));

		const reason = args.slice(1).join(" ") || "No reason provided";

		let result;
		try {
			result = await moderation.jailMember(client, guild, target, {
				reason,
				moderatorId: message.author.id,
				source: "manual",
			});
		} catch (err) {
			return message.reply(
				buildMessage(err.message || "Could not jail that member.", 0xe05252),
			);
		}

		await moderation.sendInvoke(client, guild, {
			command: "jail",
			moderator: message.member,
			targetUser: target.user,
			reason,
			caseNumber: result.case.caseNumber,
			channel: message.channel,
		});

		const text = await renderGuildThemeMessage(
			prisma,
			guild.id,
			"modCaseAction",
			{
				emoji: "\u{1F512}",
				target: `${userMention(target.id)}`,
				action: "jailed",
				case: result.case.caseNumber,
			},
		);
		return message.reply(buildMessage(text, 0x5865f2));
	},
};