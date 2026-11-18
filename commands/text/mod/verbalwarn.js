const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const moderation = require("../../../lib/moderation");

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

		let dmSent = true;
		await target
			.send({
				content:
					`You received a verbal warning in **${message.guild.name}** from <@${message.author.id}>:\n` +
					`> ${reason}\n\n` +
					"This was recorded as a verbal warning, not a formal warning. It won't count toward automatic punishments.",
				allowedMentions: { parse: [] },
			})
			.catch(() => {
				dmSent = false;
			});

		const lines = [
			"## Verbal warning",
			`<@${target.id}> — ${reason}`,
			`-# From <@${message.author.id}>. Recorded as case #${modCase.caseNumber}, but it won't count toward automatic punishments.`,
		];
		if (!dmSent) {
			lines.push("-# I couldn't DM them, so they only saw this message.");
		}

		const payload = buildMessage(lines.join("\n"), 0xfee75c);
		payload.allowedMentions = { users: [target.id] };
		return message.reply(payload);
	},
};
