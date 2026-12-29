// Extra sections shown under the existing Invites tab.
const { f, fail } = require("../fields");
const { user, memberName, roleName, commandAction } = require("../helpers");

module.exports = {
	id: "invites",
	sections: [
		{
			id: "bonus",
			title: "Role bonuses",
			description: "Members with these roles get extra invites added to their total.",
			commands: ["invites bonus"],
			perms: ["ManageGuild"],
			createLabel: "Add bonus",
			empty: "No role bonuses yet.",
			fields: [f.role("roleId", "Role", { required: true, createOnly: true }), f.number("bonus", "Bonus invites", { min: 1, max: 100000, default: 1 })],
			async items(ctx) {
				const rows = await ctx.prisma.inviteBonus.findMany({ where: { guildId: ctx.guildId }, orderBy: { bonus: "desc" } });
				return rows.map((r) => ({ id: r.id, title: roleName(ctx, r.roleId), badge: `+${r.bonus}`, values: { roleId: r.roleId, bonus: r.bonus } }));
			},
			create: (ctx, v) =>
				ctx.prisma.inviteBonus.upsert({ where: { guildId_roleId: { guildId: ctx.guildId, roleId: v.roleId } }, create: { guildId: ctx.guildId, ...v }, update: { bonus: v.bonus } }),
			update: (ctx, item, v) => ctx.prisma.inviteBonus.update({ where: { id: item.id }, data: { bonus: v.bonus } }),
			remove: (ctx, item) => ctx.prisma.inviteBonus.delete({ where: { id: item.id } }),
		},
		{
			id: "adjust",
			title: "Manual adjustments",
			description: "Add or take away invites for individual members.",
			commands: ["invites add"],
			perms: ["ManageGuild"],
			createLabel: "Adjust invites",
			removeLabel: "Clear",
			empty: "No adjustments yet.",
			fields: [
				f.member("userId", "Member", { required: true, createOnly: true }),
				f.number("amount", "Amount", { min: -100000, max: 100000, hint: "Adding changes the current adjustment. Editing sets the exact value." }),
			],
			async items(ctx) {
				const rows = await ctx.prisma.inviteAdjustment.findMany({ where: { guildId: ctx.guildId, amount: { not: 0 } }, orderBy: { updatedAt: "desc" }, take: 100 });
				return rows.map((r) => ({ id: r.id, title: memberName(ctx, r.userId), badge: `${r.amount > 0 ? "+" : ""}${r.amount}`, values: { userId: r.userId, amount: r.amount } }));
			},
			async create(ctx, v) {
				if (!v.amount) fail("Enter a non-zero amount.");
				const row = await ctx.prisma.inviteAdjustment.upsert({
					where: { guildId_userId: { guildId: ctx.guildId, userId: v.userId } },
					create: { guildId: ctx.guildId, userId: v.userId, amount: v.amount },
					update: { amount: { increment: v.amount } },
				});
				return `Adjustment is now ${row.amount}.`;
			},
			update: (ctx, item, v) => ctx.prisma.inviteAdjustment.update({ where: { id: item.id }, data: { amount: v.amount } }),
			remove: (ctx, item) => ctx.prisma.inviteAdjustment.delete({ where: { id: item.id } }),
		},
		{
			id: "board",
			title: "Invite stats",
			description: "Top inviters, member lookups and a join preview.",
			commands: ["invites leaderboard", "invites user", "invites test"],
			empty: "No invites tracked yet.",
			refresh: true,
			async items(ctx) {
				const invites = await ctx.prisma.invite.findMany({ where: { guildId: ctx.guildId }, select: { id: true, inviterId: true } });
				const byId = new Map(invites.map((i) => [i.id, i.inviterId]));
				const joins = await ctx.prisma.inviteJoin.groupBy({ by: ["inviteId"], where: { guildId: ctx.guildId, fake: false, leftAt: null, inviteId: { not: null } }, _count: { _all: true } });
				const counts = new Map();
				for (const j of joins) {
					const who = byId.get(j.inviteId);
					if (who) counts.set(who, (counts.get(who) || 0) + j._count._all);
				}
				return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n], i) => ({ id, title: `${i + 1}. ${memberName(ctx, id)}`, meta: `${n} invite${n === 1 ? "" : "s"}` }));
			},
			actions: [
				commandAction({
					id: "user",
					label: "Look up a member's invites",
					button: "Look up",
					fields: [f.member("userId", "Member", { placeholder: "You" })],
					build: (v) => `invites user${v.userId ? ` ${user(v.userId)}` : ""}`,
					mode: "private",
				}),
				commandAction({
					id: "test",
					label: "Preview a join",
					description: "Shows the welcome message and auto roles a member would get.",
					button: "Preview",
					perms: ["ManageGuild"],
					fields: [f.member("userId", "Member", { placeholder: "You" })],
					build: (v) => `invites test${v.userId ? ` ${user(v.userId)}` : ""}`,
					mode: "private",
				}),
			],
		},
		{
			id: "reset",
			title: "Reset invite data",
			commands: ["invites reset"],
			perms: ["ManageGuild"],
			actions: [
				{
					id: "reset",
					label: "Reset invites",
					button: "Reset",
					danger: true,
					confirm: "Delete this invite data? This cannot be undone.",
					fields: [
						f.select("scope", "Who", { options: [["member", "One member"], ["server", "The whole server"]], default: "member" }),
						f.member("userId", "Member", { required: true, anyUser: true, showIf: { scope: "member" } }),
					],
					async run(ctx, v) {
						const guildId = ctx.guildId;
						if (v.scope === "server") {
							await ctx.prisma.$transaction([
								ctx.prisma.inviteJoin.deleteMany({ where: { guildId } }),
								ctx.prisma.invite.deleteMany({ where: { guildId } }),
								ctx.prisma.inviteAdjustment.deleteMany({ where: { guildId } }),
							]);
							return "All invite data was reset.";
						}
						const ids = (await ctx.prisma.invite.findMany({ where: { guildId, inviterId: v.userId }, select: { id: true } })).map((i) => i.id);
						await ctx.prisma.$transaction([
							ctx.prisma.inviteJoin.deleteMany({ where: { guildId, inviteId: { in: ids } } }),
							ctx.prisma.invite.deleteMany({ where: { guildId, inviterId: v.userId } }),
							ctx.prisma.inviteAdjustment.deleteMany({ where: { guildId, userId: v.userId } }),
						]);
						return `Reset invites for ${memberName(ctx, v.userId)}.`;
					},
				},
			],
		},
	],
};
