const { f, fail } = require("../fields");
const { user, role, chan, when, jump, memberName, duration, commandAction, createViaCommand } = require("../helpers");
const giveawayFlow = require("../../giveawayFlow");
const pollFlow = require("../../pollFlow");
const uwuLock = require("../../uwuLock");
const community = require("../../serverops/community");

const noPipe = { pattern: /^[^|]+$/, patternHint: "Leave out the | character." };

module.exports = {
	id: "community",
	sections: [
		{
			id: "giveaways",
			group: "Giveaways",
			title: "Giveaways",
			description: "Members join with a button. Winners are drawn when the timer ends.",
			commands: ["giveaway start", "giveaway end", "giveaway cancel", "giveaway reroll", "giveaway list"],
			perms: ["ManageGuild"],
			createLabel: "Start giveaway",
			empty: "No giveaways yet.",
			refresh: true,
			fields: [
				f.channel("channelId", "Channel", { required: true }),
				f.text("prize", "Prize", { required: true, maxLength: 200, pattern: /^(?!.*--role).+$/, patternHint: "The prize cannot contain --role." }),
				f.duration("seconds", "Length", { min: 15, max: 30 * 86400, default: 3600, hint: "15 seconds to 30 days." }),
				f.number("winners", "Winners", { min: 1, max: 20, default: 1 }),
				f.role("roleId", "Required role", { placeholder: "Anyone can join" }),
			],
			async items(ctx) {
				const rows = await ctx.prisma.giveaway.findMany({
					where: { guildId: ctx.guildId },
					orderBy: [{ ended: "asc" }, { endsAt: "desc" }],
					take: 30,
					include: { _count: { select: { entries: true } } },
				});
				return rows.map((g) => {
					const winners = g.winnerIds ? g.winnerIds.split(",").map(user).join(", ") : "nobody";
					const state = g.cancelled ? "Cancelled" : g.ended ? "Ended" : "Open";
					return {
						id: g.id,
						title: g.prize,
						badge: state,
						badgeTone: g.ended ? undefined : "green",
						meta: `${chan(g.channelId)} · ${g._count.entries} entries · ${g.winnerCount} winner${g.winnerCount === 1 ? "" : "s"}${g.requiredRoleId ? ` · needs ${role(g.requiredRoleId)}` : ""}\n${g.ended ? (g.cancelled ? "" : `Won by ${winners}`) : `Ends ${when(g.endsAt)}`}`,
						link: g.messageId ? jump(ctx.guildId, g.channelId, g.messageId) : null,
						actions: g.ended ? (g.cancelled ? [] : ["reroll"]) : ["end", "cancel"],
						values: { channelId: g.channelId },
					};
				});
			},
			create: (ctx, v) =>
				createViaCommand(ctx, "giveaway", {}, `giveaway start ${duration(v.seconds)} ${v.winners} ${v.prize}${v.roleId ? ` --role ${role(v.roleId)}` : ""}`, { channelId: v.channelId }).then(() => "Giveaway started."),
			itemActions: [
				{
					id: "end",
					label: "End now",
					confirm: "End this giveaway and draw winners now?",
					async run(ctx, _v, item) {
						await ctx.prisma.giveaway.update({ where: { id: item.id }, data: { endsAt: new Date() } });
						if (!(await giveawayFlow.settle(ctx.client, item.id))) fail("Cassie could not reach that giveaway's channel.");
						return "Giveaway ended.";
					},
				},
				{
					id: "cancel",
					label: "Cancel",
					danger: true,
					confirm: "Cancel this giveaway without drawing winners?",
					async run(ctx, _v, item) {
						await ctx.prisma.giveaway.update({ where: { id: item.id }, data: { cancelled: true, endsAt: new Date() } });
						await giveawayFlow.settle(ctx.client, item.id);
						return "Giveaway cancelled.";
					},
				},
				commandAction({
					id: "reroll",
					label: "Reroll",
					confirm: "Draw new winners for this giveaway?",
					build: (v, item) => `giveaway reroll ${item.id}`,
					channelFor: (item) => item.values.channelId,
				}),
			],
		},
		{
			id: "polls",
			group: "Polls",
			title: "Polls",
			description: "Post a button poll and follow the results.",
			commands: ["poll"],
			createLabel: "Start poll",
			empty: "No polls yet.",
			refresh: true,
			fields: [
				f.channel("channelId", "Channel", { required: true }),
				f.text("question", "Question", { required: true, maxLength: 200, ...noPipe }),
				f.pairs("options", "Options", { addLabel: "Add option", minItems: 2, maxItems: 8, default: [{}, {}], fields: [f.text("label", "Option", { required: true, maxLength: 80, ...noPipe })] }),
				f.duration("seconds", "Close after", { min: 15, max: 14 * 86400, nullable: true, placeholder: "Never", hint: "Up to 14 days. Leave blank to keep it open." }),
				f.toggle("multi", "Allow more than one choice"),
			],
			async items(ctx) {
				const rows = await ctx.prisma.poll.findMany({
					where: { guildId: ctx.guildId },
					orderBy: [{ closed: "asc" }, { createdAt: "desc" }],
					take: 25,
					include: { choices: true, ballots: true },
				});
				return rows.map((p) => ({
					id: p.id,
					title: p.question,
					badge: p.closed ? "Closed" : "Open",
					badgeTone: p.closed ? undefined : "green",
					meta: `${chan(p.channelId)}${!p.closed && p.endsAt ? ` · closes ${when(p.endsAt)}` : ""}\n${pollFlow.withCounts(p).map((c) => `**${c.votes}** ${c.label}`).join(" · ")}`,
					link: p.messageId ? jump(ctx.guildId, p.channelId, p.messageId) : null,
					actions: p.closed || !(p.authorId === ctx.userId || ctx.can("ManageGuild")) ? [] : ["close"],
				}));
			},
			async create(ctx, v) {
				const parseTime = require("../../parseTime");
				if (!v.seconds && parseTime(v.question.split(" ")[0])) fail("The question cannot start with a duration. Set a close time or reword it.");
				const body = [v.question, ...v.options.map((o) => o.label)].join(" | ");
				await createViaCommand(ctx, "poll", {}, `poll ${v.seconds ? duration(v.seconds) + " " : ""}${body}${v.multi ? " --multi" : ""}`, { channelId: v.channelId });
				return "Poll posted.";
			},
			itemActions: [
				{
					id: "close",
					label: "Close poll",
					confirm: "Close this poll now?",
					async run(ctx, _v, item) {
						if (!(await pollFlow.closePoll(ctx.client, item.id))) fail("Cassie could not close that poll.");
						return "Poll closed.";
					},
				},
			],
		},
		{
			id: "uwu",
			group: "Uwu lock",
			title: "Uwu lock",
			description: "Messages from locked members are reposted in uwu speak.",
			commands: ["uwu lock", "uwu unlock", "uwu list"],
			perms: ["ManageMessages"],
			botPerms: ["ManageMessages", "ManageWebhooks"],
			fields: [
				f.toggle("everyone", "Lock everyone in the server"),
				f.roles("roles", "Locked roles"),
				f.members("users", "Locked members", { anyUser: true, maxItems: 100 }),
			],
			async load(ctx) {
				const [users, roles] = await Promise.all([
					ctx.prisma.uwuLockUser.findMany({ where: { guildId: ctx.guildId } }),
					ctx.prisma.uwuLockRole.findMany({ where: { guildId: ctx.guildId } }),
				]);
				return {
					everyone: roles.some((r) => r.roleId === ctx.guildId),
					roles: roles.map((r) => r.roleId).filter((id) => id !== ctx.guildId && ctx.guild.roles.cache.has(id)),
					users: users.map((u) => u.userId),
				};
			},
			async save(ctx, v) {
				for (const id of v.users) {
					if (ctx.guild.members.cache.get(id)?.user.bot) fail("Bots cannot be uwu locked.");
				}
				const roleIds = v.everyone ? [ctx.guildId, ...v.roles] : v.roles;
				await ctx.prisma.$transaction([
					ctx.prisma.uwuLockUser.deleteMany({ where: { guildId: ctx.guildId, userId: { notIn: v.users } } }),
					ctx.prisma.uwuLockUser.createMany({ data: v.users.map((userId) => ({ guildId: ctx.guildId, userId })), skipDuplicates: true }),
					ctx.prisma.uwuLockRole.deleteMany({ where: { guildId: ctx.guildId, roleId: { notIn: roleIds } } }),
					ctx.prisma.uwuLockRole.createMany({ data: roleIds.map((roleId) => ({ guildId: ctx.guildId, roleId })), skipDuplicates: true }),
				]);
				uwuLock.invalidateGuild(ctx.guildId);
			},
		},
		{
			id: "court",
			group: "Court & trivia",
			title: "Court cases",
			description: "Put a member on trial and let the server vote.",
			commands: ["court create"],
			createLabel: "Open a case",
			empty: "No court cases yet.",
			fields: [
				f.channel("channelId", "Channel", { required: true }),
				f.member("userId", "Defendant", { required: true }),
				f.duration("seconds", "Voting period", { min: 600, max: 30 * 86400, default: 3600, hint: "10 minutes to 30 days." }),
				f.text("reason", "Charge", { required: true, maxLength: 500 }),
			],
			async items(ctx) {
				const rows = await ctx.prisma.courtCase.findMany({ where: { guildId: ctx.guildId }, orderBy: { createdAt: "desc" }, take: 20 });
				return rows.map((c) => ({
					id: c.id,
					title: `${memberName(ctx, c.defendantId)}`,
					badge: c.status.toLowerCase(),
					meta: `${c.reason}\nBrought by ${user(c.prosecutorId)}${c.voteDeadline ? ` · voting ends ${when(c.voteDeadline)}` : ""}`,
					link: c.messageId ? jump(ctx.guildId, c.channelId, c.messageId) : null,
				}));
			},
			async create(ctx, v) {
				await createViaCommand(ctx, "courtCase", {}, `court create ${user(v.userId)} ${duration(v.seconds)} ${v.reason}`, { channelId: v.channelId });
				return "Court case opened.";
			},
		},
		{
			id: "trivia",
			group: "Court & trivia",
			title: "Trivia",
			description: "Rounds are answered with buttons in Discord.",
			commands: ["trivia play", "trivia board", "trivia categories"],
			empty: "Nobody has scored yet.",
			async items(ctx) {
				const rows = community.triviaBoard(await ctx.prisma.serveropsTriviaScore.findMany({ where: { guildId: ctx.guildId }, orderBy: { score: "desc" }, take: 50 }));
				return rows.map((r, i) => ({ id: `${r.userId}:${r.category}`, title: `${i + 1}. ${memberName(ctx, r.userId)}`, meta: `${r.score} points · ${r.category}` }));
			},
			actions: [
				commandAction({
					id: "play",
					label: "Start a round in Discord",
					button: "Start round",
					channel: true,
					mode: "public",
					fields: [f.select("category", "Category", { options: Object.keys(community.TRIVIA), default: "anime" })],
					build: (v) => `trivia play ${v.category}`,
				}),
			],
		},
	],
};
