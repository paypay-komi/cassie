// Settings that belong to the signed-in user. Every query is scoped to ctx.userId.
const ct = require("countries-and-timezones");
const { f, fail } = require("../fields");
const { user, chan, when, jump, memberName, duration, commandAction, LANGUAGES } = require("../helpers");
const birthday = require("../../birthday");
const rankCard = require("../../rankCard");
const profile = require("../../profile");
const { getMeowSettings } = require("../../meowSettings");
const { readLanguage, setLanguage } = require("../../utility/language");
const keepsake = require("../../keepsake");
const shelf = require("../../rpanime/shelf");
const econLogic = require("../../econ/logic");
const econStore = require("../../econ/store");
const econCat = require("../../econ/catalog");

const ZONES = Object.keys(ct.getAllTimezones()).sort();
const SHELF_STATUS = [["planned", "Planned"], ["watching", "In progress"], ["completed", "Completed"], ["hold", "On hold"], ["dropped", "Dropped"]];

async function econUser(ctx) {
	const row = await ctx.prisma.econGlobalUser.findUnique({ where: { userId: ctx.userId } });
	return row ? econStore.userFromRow(row) : econLogic.blankUser(ctx.userId);
}

async function editEconUser(ctx, data) {
	const existing = await ctx.prisma.econGlobalUser.findUnique({ where: { userId: ctx.userId } });
	if (existing) return ctx.prisma.econGlobalUser.update({ where: { userId: ctx.userId }, data });
	const blank = econStore.userToData(econLogic.blankUser(ctx.userId));
	delete blank.pendingShift;
	return ctx.prisma.econGlobalUser.create({ data: { userId: ctx.userId, ...blank, ...data } });
}

module.exports = {
	id: "personal",
	sections: [
		{
			id: "profile",
			group: "Profile",
			title: "Your profile",
			commands: ["profile", "rep", "levels card", "birthday set", "birthday remove", "birthday show"],
			fields: [
				f.textarea("bio", "Bio in this server", { maxLength: profile.BIO_MAX }),
				f.color("accent", "Rank card colour", { placeholder: "Default" }),
				f.select("month", "Birthday month", { nullable: true, placeholder: "Not set", options: birthday.MONTHS.map((m, i) => [i + 1, m[0].toUpperCase() + m.slice(1)]) }),
				f.number("day", "Birthday day", { min: 1, max: 31, nullable: true, placeholder: "Day" }),
			],
			async load(ctx) {
				const [row, accent, bday] = await Promise.all([
					ctx.prisma.memberProfile.findUnique({ where: { guildId_userId: { guildId: ctx.guildId, userId: ctx.userId } } }),
					ctx.prisma.rankCardPreference.findUnique({ where: { userId: ctx.userId } }),
					ctx.prisma.userBirthday.findUnique({ where: { userId: ctx.userId } }),
				]);
				return {
					bio: row?.bio || "",
					accent: accent ? rankCard.accentHex(accent.accent) : "",
					month: bday ? String(bday.month) : null,
					day: bday?.day ?? null,
				};
			},
			async save(ctx, v) {
				let bday = null;
				if (v.month || v.day) {
					if (!v.month || !v.day) fail("Choose both a birthday month and day.");
					bday = birthday.parseBirthday(`${v.month}/${v.day}`);
					if (!bday) fail("That birthday is not a real date.");
				}
				const bio = profile.cleanBio(v.bio || "");
				await ctx.prisma.memberProfile.upsert({
					where: { guildId_userId: { guildId: ctx.guildId, userId: ctx.userId } },
					create: { guildId: ctx.guildId, userId: ctx.userId, bio },
					update: { bio },
				});
				if (v.accent) await rankCard.setAccent(ctx.prisma, ctx.userId, rankCard.parseAccent(v.accent));
				else await rankCard.resetAccent(ctx.prisma, ctx.userId);
				if (bday) {
					await ctx.prisma.userBirthday.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, month: bday.month, day: bday.day }, update: { month: bday.month, day: bday.day } });
				} else {
					await ctx.prisma.userBirthday.deleteMany({ where: { userId: ctx.userId } });
				}
			},
			actions: [
				commandAction({ id: "view", label: "See your profile", button: "Show profile", build: () => "profile", mode: "private" }),
				commandAction({
					id: "rep",
					label: "Give reputation",
					description: "Once per person every 20 hours.",
					button: "Give rep",
					fields: [f.member("userId", "Member", { required: true })],
					build: (v) => `rep ${user(v.userId)}`,
				}),
			],
		},
		{
			id: "afk",
			group: "Profile",
			title: "Away status",
			description: "Cassie tells people who mention you that you are away.",
			commands: ["afk set", "afk remove"],
			fields: [f.toggle("away", "I'm away"), f.text("reason", "Reason", { maxLength: 200, placeholder: "Optional", showIf: { away: true } })],
			async load(ctx) {
				const row = await ctx.prisma.globalAfkUser.findUnique({ where: { userId: ctx.userId } });
				return { away: Boolean(row), reason: row?.reason === "this user is afk" ? "" : row?.reason || "" };
			},
			async save(ctx, v) {
				if (!v.away) {
					await ctx.prisma.globalAfkUser.deleteMany({ where: { userId: ctx.userId } });
					ctx.client.afk?.delete(ctx.userId);
					return "You are no longer away.";
				}
				const reason = v.reason || "this user is afk";
				const row = await ctx.prisma.globalAfkUser.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, reason }, update: { reason } });
				ctx.client.afk?.set(ctx.userId, row);
				return "You are now away.";
			},
		},
		{
			id: "time",
			group: "Profile",
			title: "Time zone",
			description: "Used for reminders and when others check your local time.",
			commands: ["time set", "time get"],
			fields: [
				f.select("zone", "Time zone", { options: ZONES, nullable: true, placeholder: "Not set" }),
				f.select("format", "Clock", { options: [["12H", "12-hour"], ["24H", "24-hour"]], default: "12H" }),
			],
			async note(ctx) {
				const row = await ctx.prisma.userTimezone.findUnique({ where: { userId: ctx.userId } });
				if (row && (!row.timeZoneString || row.timeZoneString === "NONE")) return `You currently use a fixed UTC offset of ${row.minsOffset / 60} hours. Pick a time zone to handle daylight saving.`;
				return null;
			},
			async load(ctx) {
				const row = await ctx.prisma.userTimezone.findUnique({ where: { userId: ctx.userId } });
				return { zone: ZONES.includes(row?.timeZoneString) ? row.timeZoneString : null, format: row?.timeFormat === "24H" ? "24H" : "12H" };
			},
			async save(ctx, v) {
				if (!v.zone) fail("Choose a time zone.");
				const data = { timeZoneString: v.zone, minsOffset: 0, timeFormat: v.format };
				await ctx.prisma.userTimezone.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, ...data }, update: data });
			},
			actions: [commandAction({ id: "get", label: "Check someone's time", button: "Show time", fields: [f.member("userId", "Member", { required: true })], build: (v) => `time get ${user(v.userId)}`, mode: "private" })],
		},
		{
			id: "prefs",
			group: "Preferences",
			title: "Your preferences",
			commands: ["prefix set", "prefix reset", "language", "meow", "optout"],
			fields: [
				f.text("prefix", "Personal prefix", { maxLength: 10, placeholder: "None", hint: "Works for you in every server. c. always works too." }),
				f.select("language", "Language", { options: LANGUAGES, nullable: true, placeholder: "Follow the server" }),
				f.select("meow", "Meow replies", { options: [["auto", "Follow the server"], ["on", "On"], ["off", "Off"]], default: "auto" }),
				f.toggle("voteDms", "Vote thank-you DMs"),
				f.toggle("ideaDms", "Idea update DMs"),
			],
			async load(ctx) {
				const [prefix, language, meow, vote, ideaDms] = await Promise.all([
					ctx.db.userPrefix.get(ctx.userId),
					readLanguage(ctx.prisma, "user", ctx.userId),
					getMeowSettings(ctx.prisma, { userId: ctx.userId, guildId: ctx.guildId }),
					ctx.prisma.userVoteStats.findUnique({ where: { userId: ctx.userId } }),
					ctx.db.ideas.getIdeaDmEnabled(ctx.userId),
				]);
				return {
					prefix: prefix?.prefix || "",
					language,
					meow: meow.hasUserPreference ? (meow.userEnabled ? "on" : "off") : "auto",
					voteDms: !vote?.voteDmOptOut,
					ideaDms: Boolean(ideaDms),
				};
			},
			async save(ctx, v, prev) {
				if (v.prefix === "c.") fail("c. is already the universal prefix.");
				if (v.prefix) await ctx.db.userPrefix.set(ctx.userId, v.prefix);
				else await ctx.db.userPrefix.reset(ctx.userId);
				if (v.language) await setLanguage(ctx.prisma, "user", ctx.userId, v.language);
				else await ctx.prisma.utilityLanguage.deleteMany({ where: { scope: "user", scopeId: ctx.userId } });
				if (v.meow === "auto") await ctx.prisma.userMeowSettings.deleteMany({ where: { userId: ctx.userId } });
				else await ctx.prisma.userMeowSettings.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, enabled: v.meow === "on" }, update: { enabled: v.meow === "on" } });
				if (v.voteDms !== prev.voteDms) {
					await ctx.prisma.userVoteStats.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, voteDmOptOut: !v.voteDms }, update: { voteDmOptOut: !v.voteDms } });
				}
				if (v.ideaDms !== prev.ideaDms) await ctx.db.ideas.setIdeaDmEnabled(ctx.userId, v.ideaDms);
			},
		},
		{
			id: "econprefs",
			group: "Preferences",
			title: "Economy and AI style",
			commands: ["econotify", "aistyle"],
			fields: [
				f.toggle("notifications", "Level and buff notices"),
				f.select("personality", "AI personality", { nullable: true, placeholder: "Default", options: Object.entries(econCat.PERSONALITIES).map(([k, d]) => [k, `${k}: ${d}`]) }),
				f.select("replyStyle", "AI reply style", { options: Object.keys(econCat.STYLES), default: "short" }),
			],
			async load(ctx) {
				const u = await econUser(ctx);
				return { notifications: u.notifications !== false, personality: econCat.PERSONALITIES[u.personality] ? u.personality : null, replyStyle: econCat.STYLES[u.replyStyle] ? u.replyStyle : "short" };
			},
			save: (ctx, v) => editEconUser(ctx, v),
		},
		{
			id: "blocks",
			group: "Preferences",
			title: "Action blocks",
			description: "Stop action commands such as hug between you and someone else.",
			commands: ["block", "unblock"],
			createLabel: "Block someone",
			removeLabel: "Unblock",
			empty: "You have not blocked anyone.",
			fields: [f.member("userId", "Member", { required: true })],
			async items(ctx) {
				const rows = await ctx.prisma.actionBlock.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: "desc" } });
				return rows.map((r) => ({ id: r.blockedId, title: memberName(ctx, r.blockedId) }));
			},
			async create(ctx, v) {
				if (v.userId === ctx.userId) fail("You cannot block yourself.");
				if (ctx.guild.members.cache.get(v.userId)?.user.bot) fail("Bots cannot be blocked.");
				await ctx.prisma.actionBlock.upsert({ where: { userId_blockedId: { userId: ctx.userId, blockedId: v.userId } }, create: { userId: ctx.userId, blockedId: v.userId }, update: {} });
			},
			remove: (ctx, item) => ctx.prisma.actionBlock.deleteMany({ where: { userId: ctx.userId, blockedId: item.id } }),
		},
		{
			id: "todo",
			group: "To-dos & reminders",
			title: "To-do list",
			commands: ["todo create", "todo view", "todo complete", "todo delete"],
			createLabel: "Add to-do",
			empty: "Nothing on your list.",
			fields: [f.text("content", "To-do", { required: true, maxLength: 500, wide: true })],
			async items(ctx) {
				const rows = await ctx.prisma.todolist.findMany({ where: { userId: ctx.userId }, orderBy: [{ completed: "asc" }, { createdAt: "desc" }], take: 100 });
				return rows.map((r) => ({ id: r.id, title: r.content, badge: r.completed ? "Done" : undefined, badgeTone: "green", actions: [r.completed ? "undo" : "done"], values: { content: r.content } }));
			},
			create: (ctx, v) => ctx.prisma.todolist.create({ data: { userId: ctx.userId, content: v.content } }),
			update: (ctx, item, v) => ctx.prisma.todolist.update({ where: { id: item.id }, data: { content: v.content } }),
			remove: (ctx, item) => ctx.prisma.todolist.delete({ where: { id: item.id } }),
			itemActions: [
				{ id: "done", label: "Mark done", run: (ctx, v, item) => ctx.prisma.todolist.update({ where: { id: item.id }, data: { completed: true } }).then(() => "Marked done.") },
				{ id: "undo", label: "Reopen", run: (ctx, v, item) => ctx.prisma.todolist.update({ where: { id: item.id }, data: { completed: false } }).then(() => "Reopened.") },
			],
		},
		{
			id: "reminders",
			group: "To-dos & reminders",
			title: "Reminders",
			description: "Cassie sends reminders by DM.",
			commands: ["reminders create", "reminders list"],
			createLabel: "Add reminder",
			removeLabel: "Cancel",
			empty: "No reminders.",
			fields: [
				f.duration("seconds", "Remind me in", { min: 60, max: 365 * 86400, default: 3600 }),
				f.text("content", "Reminder", { required: true, maxLength: 500 }),
			],
			async items(ctx) {
				const rows = await ctx.prisma.reminder.findMany({ where: { userId: ctx.userId }, orderBy: { remindAt: "asc" }, take: 50 });
				return rows.map((r) => ({ id: r.id, title: r.content, meta: `${when(r.remindAt)}${r.remindInChannel && r.channelId ? ` · in ${chan(r.channelId)}` : ""}` }));
			},
			async create(ctx, v) {
				const remindAt = new Date(Date.now() + v.seconds * 1000);
				let remindInChannel = false;
				try {
					const me = ctx.member?.user || (await ctx.client.users.fetch(ctx.userId));
					await me.send(`You set a reminder for "${v.content}" at ${when(remindAt)}. I will remind you in DMs!`);
				} catch {
					remindInChannel = true;
				}
				let channelId = null;
				if (remindInChannel) {
					const channel = ctx.member && require("../runner").defaultChannel(ctx.guild, ctx.member);
					if (!channel) fail("Cassie cannot DM you. Allow DMs from server members and try again.");
					channelId = channel.id;
				}
				await ctx.prisma.reminder.create({ data: { userId: ctx.userId, content: v.content, remindAt, remindInChannel, channelId } });
				require("../../../startuptasks/schedulers/startUpReminderTask").recheck(ctx.client);
				return remindInChannel ? { message: "Reminder set.", warning: `Cassie could not DM you, so the reminder will be posted in ${chan(channelId)}.` } : "Reminder set.";
			},
			remove: (ctx, item) => ctx.prisma.reminder.delete({ where: { id: item.id } }),
		},
		{
			id: "capsules",
			group: "To-dos & reminders",
			title: "Time capsules",
			description: "Send a message to your future self.",
			commands: ["timecapsule send", "timecapsule list", "timecapsule cancel"],
			createLabel: "Send capsule",
			removeLabel: "Cancel",
			empty: "No pending capsules.",
			fields: [
				f.duration("seconds", "Deliver in", { min: 60, max: 3650 * 86400, default: 7 * 86400 }),
				f.textarea("content", "Message", { required: true, maxLength: 1500 }),
			],
			async items(ctx) {
				const rows = await ctx.prisma.timeCapsule.findMany({ where: { userId: ctx.userId, sentAt: null }, orderBy: { sendAt: "asc" } });
				return rows.map((r) => ({ id: r.id, title: r.content.length > 80 ? r.content.slice(0, 80) + "…" : r.content, meta: `Arrives ${when(r.sendAt)}` }));
			},
			async create(ctx, v) {
				await ctx.prisma.timeCapsule.create({ data: { userId: ctx.userId, content: v.content, sendAt: new Date(Date.now() + v.seconds * 1000) } });
				require("../../../startuptasks/data/startUpTimeCapsuleTask").recheck(ctx.client);
				return `Capsule scheduled in ${duration(v.seconds)}.`;
			},
			remove: (ctx, item) => ctx.prisma.timeCapsule.delete({ where: { id: item.id } }),
		},
		{
			id: "keepsakes",
			group: "Collections",
			title: "Saved messages",
			description: "Messages you kept from this server.",
			commands: ["keep save", "keep list", "keep forget"],
			createLabel: "Save a message",
			removeLabel: "Forget",
			empty: "You have not saved any messages here.",
			fields: [f.text("link", "Message link", { required: true, createOnly: true, placeholder: "https://discord.com/channels/…" }), f.text("note", "Note", { maxLength: 200, placeholder: "Optional" })],
			async items(ctx) {
				const rows = await ctx.prisma.keepsake.findMany({ where: { guildId: ctx.guildId, userId: ctx.userId }, orderBy: { createdAt: "desc" } });
				return rows.map((r) => ({ id: r.id, title: r.note || r.excerpt, meta: `${r.note ? r.excerpt + "\n" : ""}${chan(r.channelId)}`, link: jump(ctx.guildId, r.channelId, r.messageId), values: { note: r.note } }));
			},
			async create(ctx, v) {
				const ref = keepsake.parseMessageRef(v.link);
				if (!ref || ref.guildId !== ctx.guildId) fail("Paste a message link from this server.");
				const where = { userId_guildId_messageId: { userId: ctx.userId, guildId: ctx.guildId, messageId: ref.messageId } };
				const before = await ctx.prisma.keepsake.findUnique({ where });
				const result = await ctx.run(`keep save ${v.link}${v.note ? ` ${v.note}` : ""}`, { mode: "private" });
				const after = await ctx.prisma.keepsake.findUnique({ where });
				if (!after || (before && after.note === before.note && after.excerpt === before.excerpt && !/Updated/.test(result.reply))) fail(result.reply);
				return "Message saved.";
			},
			update: (ctx, item, v) => ctx.prisma.keepsake.update({ where: { id: item.id }, data: { note: keepsake.cleanNote(v.note || "") } }),
			remove: (ctx, item) => ctx.prisma.keepsake.delete({ where: { id: item.id } }),
		},
		{
			id: "shelf",
			group: "Collections",
			title: "Anime and manga shelf",
			commands: ["myshelf"],
			createLabel: "Add title",
			removeLabel: "Remove",
			empty: "Your shelf is empty.",
			fields: [
				f.select("kind", "Type", { options: [["anime", "Anime"], ["manga", "Manga"]], default: "anime", createOnly: true }),
				f.text("title", "Title", { required: true, minLength: 2, maxLength: 120, createOnly: true }),
				f.select("status", "Status", { options: SHELF_STATUS, default: "planned" }),
				f.number("score", "Score", { min: 1, max: 10, nullable: true, placeholder: "Not rated" }),
			],
			async items(ctx) {
				const rows = await ctx.prisma.rpanimeMediaEntry.findMany({ where: { userId: ctx.userId }, orderBy: { title: "asc" } });
				return rows.map((r) => ({
					id: r.id,
					title: r.title,
					badge: r.kind === "MANGA" ? "Manga" : "Anime",
					meta: `${r.status}${r.score ? ` · ${r.score}/10` : ""}`,
					values: { kind: r.kind, status: r.status === "reading" ? "watching" : r.status, score: r.score },
				}));
			},
			async create(ctx, v) {
				const entries = await ctx.prisma.rpanimeMediaEntry.findMany({ where: { userId: ctx.userId } });
				const res = shelf.addToShelf(entries, { kind: v.kind, title: v.title });
				if (!res.ok) fail(res.text);
				const e = res.entry;
				await ctx.prisma.rpanimeMediaEntry.create({ data: { userId: ctx.userId, kind: e.kind, title: e.title, titleKey: e.titleKey, status: shelf.canonicalStatus(e.kind, v.status), score: v.score } });
			},
			update: (ctx, item, v) => ctx.prisma.rpanimeMediaEntry.update({ where: { id: item.id }, data: { status: shelf.canonicalStatus(item.values.kind, v.status), score: v.score } }),
			remove: (ctx, item) => ctx.prisma.rpanimeMediaEntry.delete({ where: { id: item.id } }),
		},
		{
			id: "contact",
			group: "Data & feedback",
			title: "Feedback, reports and your data",
			commands: ["feedback", "report", "mydata"],
			actions: [
				{
					id: "feedback",
					label: "Send feedback to Cassie's team",
					button: "Send feedback",
					fields: [f.textarea("content", "Feedback", { required: true, maxLength: 1000 })],
					async run(ctx, v) {
						await ctx.prisma.utilityFeedback.create({ data: { userId: ctx.userId, guildId: ctx.guildId, kind: "feedback", content: v.content } });
						return "Thanks, your feedback was sent.";
					},
				},
				{
					id: "report",
					label: "Report a user or this server",
					button: "Send report",
					confirm: "Send this report to Cassie's team?",
					fields: [
						f.select("kind", "Report", { options: [["user", "A user"], ["server", "This server"]], default: "user" }),
						f.member("userId", "User", { required: true, anyUser: true, showIf: { kind: "user" } }),
						f.textarea("content", "What happened?", { required: true, maxLength: 1000 }),
					],
					async run(ctx, v) {
						const isUser = v.kind === "user";
						await ctx.prisma.utilityFeedback.create({ data: { userId: ctx.userId, guildId: ctx.guildId, kind: isUser ? "report-user" : "report-server", targetId: isUser ? v.userId : ctx.guildId, content: v.content } });
						return "Your report was sent.";
					},
				},
				{
					id: "mydata",
					label: "Export your data",
					description: "Downloads everything Cassie has stored about you.",
					button: "Export",
					async run(ctx) {
						const { parseSchema } = require("../../userDataMapper");
						const tables = {};
						for (const [model, fields] of Object.entries(parseSchema())) {
							const where = fields.length === 1 ? { [fields[0].field]: ctx.userId } : { OR: fields.map((x) => ({ [x.field]: ctx.userId })) };
							const rows = await ctx.prisma[model]?.findMany({ where }).catch(() => null);
							if (rows?.length) tables[model] = rows;
						}
						const json = JSON.stringify({ userId: ctx.userId, tables }, (k, v) => (typeof v === "bigint" ? v.toString() : v), 2);
						const buf = Buffer.from(json, "utf8");
						if (buf.length > 8_000_000) fail("Your export is too large for the dashboard. Use mydata in a DM with Cassie.");
						return { reply: `Your data export is ready (${Object.keys(tables).length} tables).`, files: [{ name: `mydata-${ctx.userId}.json`, url: `data:application/json;base64,${buf.toString("base64")}` }] };
					},
				},
			],
		},
	],
};
