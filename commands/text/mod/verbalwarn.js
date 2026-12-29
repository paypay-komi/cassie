const { PermissionsBitField, userMention } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const moderation = require("../../../lib/moderation");
const { renderGuildThemeMessage } = require("../../../lib/themes");

module.exports = {
	commandId: "73037fed-13f6-42a7-bcdf-f950671087aa",
	name: "verbalwarn",
	parent: "mod",
	description: "Give a member an unlogged verbal warning",
	usage: "mod verbalwarn <@user> <reason>",
	aliases: ["verbal", "vw", "v-warn", "softwarn"],
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ModerateMembers],

	async execute(message, args) {
		const target = message.mentions.members.first();
		if (!target) {
			return message.reply(
				buildMessage("Mention a member to verbally warn."),
			);
		}
		if (target.id === message.author.id) {
			return message.reply(
				buildMessage("You cannot verbally warn yourself."),
			);
		}

		const reason = args.slice(1).join(" ").trim();
		if (!reason) {
			return message.reply(
				buildMessage(
					"Provide a reason. Usage: `mod verbalwarn <@user> <reason>`",
				),
			);
		}

		const modCase = await moderation.createCase({
			prisma: message.client.db.prisma,
			guildId: message.guild.id,
			moderatorId: message.author.id,
			targetId: target.id,
			type: "verbal_warn",
			reason,
		});
		await moderation.logModCase(message.client, message.guild, modCase);

		const prisma = message.client.db.prisma;
		let dmSent = true;
		const dmContent = await renderGuildThemeMessage(
			prisma,
			message.guild.id,
			"verbalWarnDm",
			{
				guild: message.guild.name,
				moderator: `${userMention(message.author.id)}`,
				reason,
			},
		);
		await target
			.send({
				content: dmContent,
				allowedMentions: { parse: [] },
			})
			.catch(() => {
				dmSent = false;
			});

		const dmNote = dmSent
			? ""
			: await renderGuildThemeMessage(
					prisma,
					message.guild.id,
					"verbalWarnDmFailed",
				);
		const content = await renderGuildThemeMessage(
			prisma,
			message.guild.id,
			"verbalWarnChannel",
			{
				target: `${userMention(target.id)}`,
				reason,
				moderator: `${userMention(message.author.id)}`,
				case: modCase.caseNumber,
				dmNote,
			},
		);

		const payload = buildMessage(content, 0xfee75c);
		payload.allowedMentions = { users: [target.id] };
		return message.reply(payload);
	},
};
