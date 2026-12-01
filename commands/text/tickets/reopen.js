const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");
const tickets = require("../../../lib/tickets");

module.exports = {
	commandId: "80cf8eea-be46-44e8-af82-e5828a949749",
	name: "reopen",
	parent: "tickets",
	description: "Reopen a closed ticket",
	usage: "tickets reopen",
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

		const ticket = await tickets.getTicketByChannel(
			prisma,
			guild.id,
			message.channel.id,
		);
		if (!ticket) {
			return message.reply(
				buildMessage(
					await theme("ticketNotTicketChannel"),
					0xe05252,
				),
			);
		}
		if (ticket.status !== "closed") {
			return message.reply(
				buildMessage(await theme("ticketNotClosed"), 0xe05252),
			);
		}
		if (!tickets.isSupportMember(message.member, ticket.option)) {
			return message.reply(
				buildMessage(
					await theme("ticketOnlySupportReopen"),
					0xe05252,
				),
			);
		}

		const result = await tickets.reopenTicket({
			client: message.client,
			guild,
			prisma,
			ticketId: ticket.id,
			reopenedBy: message.author.id,
		});
		if (result.error) {
			return message.reply(buildMessage(result.error, 0xe05252));
		}

		return message.reply(
			buildMessage(await theme("ticketReopened"), 0x57f287),
		);
	},
};
