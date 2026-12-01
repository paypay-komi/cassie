const { userMention, channelMention, roleMention } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const tickets = require("../../../lib/tickets");

const STATUS_NAMES = {
	open: "Open",
	claimed: "Claimed",
	closed: "Closed",
	deleted: "Deleted",
};

module.exports = {
	commandId: "2a6fb950-dace-4794-89c2-f6060312ec2f",
	name: "info",
	parent: "tickets",
	description: "Show details about this ticket",
	usage: "tickets info",
	dmUse: false,

	async execute(message) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;

		const ticket = await tickets.getTicketByChannel(
			prisma,
			guild.id,
			message.channel.id,
		);
		if (!ticket) {
			return message.reply(buildMessage("This is not a ticket channel.", 0xe05252));
		}
		if (
			!tickets.canManageTicket({
				member: message.member,
				ticket,
				option: ticket.option,
			})
		) {
			return message.reply(buildMessage("You cannot view this ticket's information.", 0xe05252));
		}

		const lines = [
			`**Owner:** ${userMention(ticket.ownerId)}`,
			`**Status:** ${STATUS_NAMES[ticket.status] || ticket.status}`,
			`**Category:** ${ticket.option?.label || ticket.subject || "Unknown"}`,
			`**Panel:** ${ticket.panel?.name || "Unknown"}`,
			`**Created:** <t:${Math.floor(new Date(ticket.createdAt).getTime() / 1000)}:f> (<t:${Math.floor(new Date(ticket.createdAt).getTime() / 1000)}:R>)`,
		];

		if (ticket.claimedById) {
			lines.push(`**Claimed by:** ${userMention(ticket.claimedById)}`);
		}
		if (ticket.priority > 0) {
			lines.push(`**Priority:** ${ticket.priority}`);
		}
		if (ticket.status === "closed") {
			if (ticket.closedById) lines.push(`**Closed by:** ${userMention(ticket.closedById)}`);
			if (ticket.closedAt) {
				lines.push(`**Closed:** <t:${Math.floor(new Date(ticket.closedAt).getTime() / 1000)}:R>`);
			}
			if (ticket.closeReason) {
				lines.push(`**Close reason:** ${ticket.closeReason}`);
			}
		}

		const answers = Array.isArray(ticket.formData)
			? ticket.formData
					.filter((field) => field?.value)
					.map((field) => `**${field.label}:** ${field.value}`)
			: [];
		if (answers.length) {
			lines.push(`\n**Request details**\n${answers.join("\n").slice(0, 1500)}`);
		}

		return message.reply(
			buildMessage(
				`## 🎫 Ticket Info\n${lines.join("\n").slice(0, 3600)}`,
				0x5865f2,
			),
		);
	},
};
