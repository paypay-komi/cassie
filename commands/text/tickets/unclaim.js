const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");
const tickets = require("../../../lib/tickets");

module.exports = {
	commandId: "b0ad12d7-111c-4702-8f58-044be5df73c7",
	name: "unclaim",
	parent: "tickets",
	aliases: ["release"],
	description: "Release the current ticket",
	usage: "tickets unclaim",
	dmUse: false,
	requiredBotPermissions: [
		PermissionsBitField.Flags.ManageRoles,
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],

	async execute(message) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const theme = (key) =>
			renderGuildThemeMessage(prisma, guild.id, key);

		const ticket = await tickets.getTicketForChannel(
			prisma,
			guild.id,
			message.channel.id,
		);
		if (!ticket) {
			return message.reply(
				buildMessage(await theme("ticketNotActive"), 0xe05252),
			);
		}

		const result = await tickets.unclaimTicket({
			client: message.client,
			guild,
			prisma,
			ticketId: ticket.id,
			actor: message.member,
		});
		if (result.error) {
			return message.reply(buildMessage(result.error, 0xe05252));
		}

		return message.reply(
			buildMessage(await theme("ticketReleased"), 0x57f287),
		);
	},
};
