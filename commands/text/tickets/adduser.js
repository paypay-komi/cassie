const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const tickets = require("../../../lib/tickets");

module.exports = {
	commandId: "08bd2203-0ce8-4cee-92d1-7b82e52f65ac",
	name: "adduser",
	parent: "tickets",
	description: "Add a user to this ticket",
	usage: "tickets adduser <@user>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],

	async execute(message) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const channel = message.channel;

		const ticket = await tickets.getTicketForChannel(prisma, guild.id, channel.id);
		if (!ticket) {
			return message.reply(buildMessage("This is not an active ticket channel.", 0xe05252));
		}
		if (
			!tickets.canManageTicket({
				member: message.member,
				ticket,
				option: ticket.option,
			})
		) {
			return message.reply(buildMessage("You cannot manage this ticket.", 0xe05252));
		}

		const target = message.mentions.members.first();
		if (!target) {
			return message.reply(buildMessage("Mention a member to add.", 0xe05252));
		}
		if (target.id === message.client.user.id) {
			return message.reply(buildMessage("I already have access to this ticket.", 0xe05252));
		}

		try {
			if (channel.isThread?.()) {
				await channel.members.add(target.id);
			} else {
				await channel.permissionOverwrites.edit(target.id, {
					ViewChannel: true,
					SendMessages: true,
					ReadMessageHistory: true,
					AttachFiles: true,
					EmbedLinks: true,
				});
			}
		} catch (err) {
			return message.reply(buildMessage(`Failed: ${err.message}`, 0xe05252));
		}

		return message.reply(
			buildMessage(`${target} added to this ticket.`, 0x57f287),
		);
	},
};
