const { userMention, channelMention, roleMention } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const tickets = require("../../../lib/tickets");

module.exports = {
	commandId: "8a26df69-1f05-4d64-89bd-6ab94533ec77",
	name: "list",
	parent: "tickets",
	description: "List open tickets",
	usage: "tickets list",
	dmUse: false,

	async execute(message) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;

		const isSupport = await tickets.isGuildSupportMember({
			prisma,
			guildId: guild.id,
			member: message.member,
		});
		if (!isSupport) {
			return message.reply(buildMessage("Only support staff can list tickets.", 0xe05252));
		}

		const openTickets = await prisma.ticket.findMany({
			where: {
				guildId: guild.id,
				status: { in: tickets.ACTIVE_STATUSES },
			},
			orderBy: { createdAt: "desc" },
		});

		if (!openTickets.length) {
			return message.reply(buildMessage("No open tickets.", 0x57f287));
		}

		const lines = openTickets.slice(0, 20).map((ticket) => {
			const channel = guild.channels.cache.get(ticket.channelId);
			const status = ticket.status === "claimed" && ticket.claimedById
				? `claimed by ${userMention(ticket.claimedById)}`
				: "open";
			return `${channel ? `${channel}` : `\`${ticket.channelId}\``} — ${userMention(ticket.ownerId)} — ${status} — <t:${Math.floor(new Date(ticket.createdAt).getTime() / 1000)}:R>`;
		});

		const extra = openTickets.length > 20
			? `\n\nShowing 20 of ${openTickets.length} tickets.`
			: "";

		return message.reply(
			buildMessage(
				`## 🎫 Open Tickets (${openTickets.length})\n${lines.join("\n")}${extra}`,
				0x5865f2,
			),
		);
	},
};
