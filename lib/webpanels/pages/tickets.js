// Open ticket management shown under the existing Tickets tab.
const { f } = require("../fields");
const { user, chan, when, jump, memberName, commandAction } = require("../helpers");
const tickets = require("../../tickets");

const inTicket = (id, label, extra = {}) =>
	commandAction({ id, label, build: () => `tickets ${id}`, channelFor: (item) => item.values.channelId, ...extra });

module.exports = {
	id: "tickets",
	sections: [
		{
			id: "open",
			title: "Tickets",
			description: "Manage open and recently closed tickets.",
			commands: ["tickets list", "tickets claim", "tickets unclaim", "tickets close", "tickets reopen", "tickets adduser", "tickets removeuser", "tickets note", "tickets notes", "tickets info", "tickets transcript"],
			memberOnly: true,
			gate: async (ctx) => ((await tickets.isGuildSupportMember({ prisma: ctx.prisma, guildId: ctx.guildId, member: ctx.member })) ? null : "Only support staff can manage tickets."),
			empty: "No tickets yet.",
			refresh: true,
			async items(ctx) {
				if (!(await tickets.isGuildSupportMember({ prisma: ctx.prisma, guildId: ctx.guildId, member: ctx.member }))) return [];
				const [open, closed] = await Promise.all([
					ctx.prisma.ticket.findMany({ where: { guildId: ctx.guildId, status: { in: tickets.ACTIVE_STATUSES } }, orderBy: { createdAt: "desc" }, take: 50, include: { option: true, _count: { select: { notes: true } } } }),
					ctx.prisma.ticket.findMany({ where: { guildId: ctx.guildId, status: "closed" }, orderBy: { closedAt: "desc" }, take: 10, include: { option: true, _count: { select: { notes: true } } } }),
				]);
				return [...open, ...closed].map((t) => {
					const active = tickets.ACTIVE_STATUSES.includes(t.status);
					const actions = active ? [t.claimedById ? "unclaim" : "claim", "adduser", "removeuser", "note", "notes", "info", "transcript", "close"] : ["reopen", "notes", "transcript"];
					return {
						id: t.id,
						title: t.subject || `${t.option?.label || "Ticket"} · ${memberName(ctx, t.ownerId)}`,
						badge: t.status,
						badgeTone: t.status === "open" ? "green" : t.status === "claimed" ? "blue" : undefined,
						meta: `${chan(t.channelId)} · opened by ${user(t.ownerId)} ${when(t.createdAt)}${t.claimedById ? ` · claimed by ${user(t.claimedById)}` : ""}${t._count.notes ? ` · ${t._count.notes} notes` : ""}${t.closeReason ? `\nClosed: ${t.closeReason}` : ""}`,
						link: jump(ctx.guildId, t.channelId),
						actions,
						values: { channelId: t.channelId },
					};
				});
			},
			itemActions: [
				inTicket("claim", "Claim"),
				inTicket("unclaim", "Unclaim"),
				inTicket("adduser", "Add member", { fields: [f.member("userId", "Member", { required: true })], build: (v) => `tickets adduser ${user(v.userId)}` }),
				inTicket("removeuser", "Remove member", { fields: [f.member("userId", "Member", { required: true })], build: (v) => `tickets removeuser ${user(v.userId)}` }),
				inTicket("note", "Add note", { fields: [f.textarea("text", "Staff note", { required: true, maxLength: 1000 })], build: (v) => `tickets note ${v.text}` }),
				inTicket("notes", "Notes", { mode: "private" }),
				inTicket("info", "Details", { mode: "private" }),
				inTicket("transcript", "Transcript", { mode: "private" }),
				inTicket("close", "Close", { danger: true, confirm: "Close this ticket?", fields: [f.text("reason", "Reason", { maxLength: 500, placeholder: "Optional" })], build: (v) => `tickets close${v.reason ? ` ${v.reason}` : ""}` }),
				inTicket("reopen", "Reopen"),
			],
		},
	],
};
