const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");
const tickets = require("../../../lib/tickets");

module.exports = {
	commandId: "616829fc-34ce-4240-96eb-ae3b54f8fd25",
	name: "note",
	parent: "tickets",
	description: "Add a staff-only note to this ticket",
	usage: "tickets note <text>",
	dmUse: false,

	async execute(message, args) {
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
		if (!tickets.isSupportMember(message.member, ticket.option)) {
			return message.reply(buildMessage("Only support staff can add ticket notes.", 0xe05252));
		}

		const content = args.join(" ").trim();
		if (!content) {
			return message.reply(buildMessage("Provide the note text.", 0xe05252));
		}
		if (content.length > 1000) {
			return message.reply(buildMessage("Notes must be 1000 characters or fewer.", 0xe05252));
		}

		await prisma.ticketNote.create({
			data: {
				ticketId: ticket.id,
				userId: message.author.id,
				content,
			},
		});

		return message.reply(
			buildMessage(await theme("ticketNoteAdded"), 0x57f287),
		);
	},
};
