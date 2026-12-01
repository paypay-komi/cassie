const { userMention, channelMention, roleMention } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const tickets = require("../../../lib/tickets");

module.exports = {
	commandId: "286a7677-9f0f-4649-b7d0-0d496f65e850",
	name: "notes",
	parent: "tickets",
	description: "View staff notes for this ticket",
	usage: "tickets notes",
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
		if (!tickets.isSupportMember(message.member, ticket.option)) {
			return message.reply(buildMessage("Only support staff can view ticket notes.", 0xe05252));
		}

		const [notes, total] = await Promise.all([
			prisma.ticketNote.findMany({
				where: { ticketId: ticket.id },
				orderBy: { createdAt: "desc" },
				take: 10,
			}),
			prisma.ticketNote.count({ where: { ticketId: ticket.id } }),
		]);

		if (!notes.length) {
			return message.reply(buildMessage("No staff notes on this ticket.", 0x57f287));
		}

		const lines = notes.reverse().map((note) => {
			const content = note.content.length > 180
				? `${note.content.slice(0, 180)}...`
				: note.content;
			return `<t:${Math.floor(new Date(note.createdAt).getTime() / 1000)}:R> ${userMention(note.userId)}: ${content}`;
		});
		const footer = total > notes.length
			? `\n\nShowing the latest ${notes.length} of ${total} notes.`
			: "";

		return message.reply(
			buildMessage(
				`## 🗒️ Staff Notes (${total})\n${lines.join("\n")}${footer}`,
				0x5865f2,
			),
		);
	},
};
