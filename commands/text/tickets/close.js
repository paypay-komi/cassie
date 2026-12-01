const { PermissionsBitField } = require("discord.js");
const tickets = require("../../../lib/tickets");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");

module.exports = {
	commandId: "779e7d35-d1ff-4b5f-94f8-c46e50b7e800",
	name: "close",
	parent: "tickets",
	description: "Close the current ticket",
	usage: "tickets close [reason]",
	dmUse: false,
	requiredBotPermissions: [
		PermissionsBitField.Flags.ManageRoles,
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.AttachFiles,
	],

	async execute(message, args) {
		const client = message.client;
		const prisma = client.db.prisma;
		const guild = message.guild;
		const theme = (key) =>
			renderGuildThemeMessage(prisma, guild.id, key);

		const ticket = await tickets.getTicketForChannel(
			prisma,
			guild.id,
			message.channel.id,
		);
		if (!ticket) {
			const existing = await tickets.getTicketByChannel(
				prisma,
				guild.id,
				message.channel.id,
			);
			if (existing?.status === "closed") {
				return message.reply(
					buildMessage(
						await theme("ticketAlreadyClosed"),
						0xe05252,
					),
				);
			}
			return message.reply(
				buildMessage(await theme("ticketNotActive"), 0xe05252),
			);
		}
		if (
			!tickets.canManageTicket({
				member: message.member,
				ticket,
				option: ticket.option,
			})
		) {
			return message.reply(
				buildMessage(await theme("ticketCannotClose"), 0xe05252),
			);
		}

		const reason = args.join(" ").trim() || "No reason provided";
		const result = await tickets.closeTicket({
			client,
			guild,
			prisma,
			ticketId: ticket.id,
			closedBy: message.author.id,
			reason,
		});
		if (result.error) {
			return message.reply(buildMessage(result.error, 0xe05252));
		}

		return message.reply(
			buildMessage(await theme("ticketClosed"), 0xe05252),
		);
	},
};
