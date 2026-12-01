const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");
const tickets = require("../../../lib/tickets");

module.exports = {
	commandId: "8699e251-0acb-4521-84c0-d1702dfe3765",
	name: "claim",
	parent: "tickets",
	description: "Claim the current ticket",
	usage: "tickets claim",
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
		if (!tickets.isSupportMember(message.member, ticket.option)) {
			return message.reply(
				buildMessage(
					await theme("ticketOnlySupportClaim"),
					0xe05252,
				),
			);
		}

		const result = await tickets.claimTicket({
			client: message.client,
			guild,
			prisma,
			ticketId: ticket.id,
			claimer: message.author,
		});
		if (result.error) {
			return message.reply(buildMessage(result.error, 0xe05252));
		}

		return message.reply(
			buildMessage(await theme("ticketClaimed"), 0x57f287),
		);
	},
};
