const { f, fail } = require("../fields");
const { user, role, chan, when, memberName, duration, commandAction } = require("../helpers");
const { levelmodForm, modGate } = require("../levelmodShared");
const cases = require("../../levelmod/cases");
const purge = require("../../levelmod/purge");
const roles = require("../../levelmod/roles");
const builder = require("../../levelmod/builder");

const reason = (required = false) => f.text("reason", "Reason", { maxLength: 400, required, placeholder: required ? "" : "Optional" });
const target = () => f.member("userId", "Member", { required: true });
const tail = (v) => (v.reason ? ` ${v.reason}` : "");

function modAction(cmd, label, perm, { danger = false, required = false, description } = {}) {
	return commandAction({
		id: cmd,
		label,
		description,
		button: label,
		perms: [perm],
		staff: true,
		danger,
		confirm: danger ? `${label} this member?` : undefined,
		fields: [target(), reason(required)],
		build: (v) => `mod ${cmd} ${user(v.userId)}${tail(v)}`,
	});
}

const TEXT_PURGES = ["contains", "not", "starts", "ends"];
const PURGE_LABELS = {
	bots: "were sent by bots",
	commands: "are commands",
	embeds: "have embeds",
	images: "have images",
	links: "have links",
	invites: "have invites",
	mentions: "mention someone",
	text: "are plain text",
	contains: "contain",
	not: "do not contain",
	starts: "start with",
	ends: "end with",
};

async function setStaff(ctx, kind, ids) {
	await ctx.prisma.$transaction([
		ctx.prisma.levelmodStaffRole.deleteMany({ where: { guildId: ctx.guildId, kind } }),
		ctx.prisma.levelmodStaffRole.createMany({ data: ids.map((roleId) => ({ guildId: ctx.guildId, roleId, kind })) }),
	]);
}

module.exports = {
	id: "staff",
	sections: [
		{
			id: "punish",
			group: "Actions",
			title: "Member actions",
			description: "Run moderation actions from here. Each one uses the same rules and case logging as the Discord command.",
			commands: ["mod warn", "mod verbalwarn", "mod timeout", "mod kick", "mod ban", "mod softban", "mod hardban", "mod unban", "mod untimeout", "levelmod softmute", "levelmod forceban"],
			actions: [
				modAction("warn", "Warn", "ModerateMembers"),
				modAction("verbalwarn", "Verbal warning", "ModerateMembers", { required: true }),
				commandAction({
					id: "timeout",
					label: "Timeout",
					button: "Timeout",
					staff: true, perms: ["ModerateMembers"],
					fields: [target(), f.duration("seconds", "Length", { min: 60, max: 28 * 86400, default: 600 }), reason()],
					build: (v) => `mod timeout ${user(v.userId)} ${v.seconds}s${tail(v)}`,
				}),
				modAction("untimeout", "Remove timeout", "ModerateMembers"),
				commandAction({
					id: "softmute",
					label: "Mute with server default",
					button: "Mute",
					gate: modGate,
					fields: [target(), f.duration("seconds", "Length", { min: 1, max: 28 * 86400, nullable: true, placeholder: "Server default" }), reason()],
					build: (v) => `levelmod softmute ${user(v.userId)}${v.seconds ? ` ${v.seconds}s` : ""}${tail(v)}`,
				}),
				modAction("kick", "Kick", "KickMembers", { danger: true }),
				modAction("ban", "Ban", "BanMembers", { danger: true }),
				modAction("softban", "Softban", "BanMembers", { danger: true, description: "Bans, deletes recent messages, then unbans." }),
				modAction("hardban", "Hardban", "BanMembers", { danger: true, description: "Bans and deletes the member's messages." }),
				commandAction({
					id: "forceban",
					label: "Ban by user ID",
					description: "Works for people who are not in the server. Uses the default ban settings.",
					button: "Ban user ID",
					gate: modGate,
					danger: true,
					confirm: "Ban this user?",
					fields: [f.userId("userId", "User ID", { required: true }), f.duration("seconds", "Length", { min: 1, max: 365 * 86400, nullable: true, placeholder: "Server default" }), reason()],
					build: (v) => `levelmod forceban ${v.userId}${v.seconds ? ` ${v.seconds}s` : ""}${tail(v)}`,
				}),
				commandAction({
					id: "unban",
					label: "Unban",
					button: "Unban",
					staff: true, perms: ["BanMembers"],
					fields: [f.userId("userId", "User ID", { required: true }), reason()],
					build: (v) => `mod unban ${v.userId}${tail(v)}`,
				}),
			],
		},
		{
			id: "jail",
			group: "Actions",
			title: "Jail and mutes",
			description: "Uses the jail, imute and rmute roles configured on the Moderation page.",
			commands: ["mod jail", "mod unjail", "mod imute", "mod iunmute", "mod rmute", "mod runmute"],
			perms: ["ModerateMembers"],
			staff: true,
			actions: [
				modAction("jail", "Jail", "ModerateMembers"),
				modAction("unjail", "Release from jail", "ModerateMembers"),
				modAction("imute", "Text mute", "ModerateMembers"),
				modAction("iunmute", "Remove text mute", "ModerateMembers"),
				modAction("rmute", "Voice mute", "ModerateMembers"),
				modAction("runmute", "Remove voice mute", "ModerateMembers"),
			],
		},
		{
			id: "cases",
			group: "Cases",
			title: "Moderation cases",
			description: "The 100 most recent cases. Edit a reason, attach proof or remove a case.",
			commands: ["mod case", "mod history", "levelmod caseedit", "levelmod caseproof", "levelmod unwarn", "levelmod clearwarns"],
			gate: modGate,
			restricted: true,
			empty: "No moderation cases yet.",
			refresh: true,
			fields: [
				f.textarea("reason", "Reason", { required: true, maxLength: 500 }),
				f.url("proofUrl", "Proof image link", { placeholder: "Optional image URL" }),
			],
			async items(ctx) {
				const rows = await ctx.prisma.moderationCase.findMany({ where: { guildId: ctx.guildId }, orderBy: { caseNumber: "desc" }, take: 100 });
				const extras = await ctx.prisma.levelmodCaseExtra.findMany({ where: { guildId: ctx.guildId, caseNumber: { in: rows.map((r) => r.caseNumber) } } });
				const proof = new Map(extras.map((e) => [e.caseNumber, e.proofUrl]));
				return rows.map((r) => {
					const url = proof.get(r.caseNumber);
					return {
						id: r.id,
						title: `#${r.caseNumber} ${r.type.replace("_", " ")} · ${memberName(ctx, r.targetId)}`,
						badge: r.duration ? duration(r.duration) : undefined,
						meta: `${r.reason || "No reason"}\nBy ${user(r.moderatorId)} · ${when(r.createdAt)}${url ? ` · [Proof](${url})` : ""}`,
						values: { caseNumber: r.caseNumber, reason: r.reason || "", proofUrl: url || "" },
					};
				});
			},
			async update(ctx, item, v) {
				const plan = cases.planCaseChange({ op: "edit", reason: v.reason });
				if (plan.error) fail(plan.error);
				await ctx.prisma.moderationCase.update({ where: { id: item.id }, data: { reason: plan.reason } });
				const caseNumber = item.values.caseNumber;
				if ((v.proofUrl || "") !== item.values.proofUrl) {
					await ctx.prisma.levelmodCaseExtra.upsert({
						where: { guildId_caseNumber: { guildId: ctx.guildId, caseNumber } },
						create: { guildId: ctx.guildId, caseNumber, proofUrl: v.proofUrl },
						update: { proofUrl: v.proofUrl, deleted: false },
					});
				}
				return `Case #${caseNumber} updated.`;
			},
			async remove(ctx, item) {
				const caseNumber = item.values.caseNumber;
				await ctx.prisma.moderationCase.delete({ where: { id: item.id } });
				await ctx.prisma.levelmodCaseExtra.upsert({
					where: { guildId_caseNumber: { guildId: ctx.guildId, caseNumber } },
					create: { guildId: ctx.guildId, caseNumber, deleted: true },
					update: { deleted: true },
				});
				return `Case #${caseNumber} deleted.`;
			},
			actions: [
				commandAction({
					id: "history",
					label: "Member history",
					button: "Show history",
					staff: true, perms: ["ModerateMembers"],
					fields: [f.member("userId", "Member", { required: true, anyUser: true })],
					build: (v) => `mod history ${user(v.userId)}`,
					mode: "private",
				}),
				{
					id: "clearwarns",
					label: "Clear a member's warnings",
					button: "Clear warnings",
					danger: true,
					confirm: "Remove every warning case for this member?",
					fields: [f.member("userId", "Member", { required: true, anyUser: true })],
					async run(ctx, v) {
						const rows = await ctx.prisma.moderationCase.findMany({ where: { guildId: ctx.guildId, targetId: v.userId } });
						const ids = cases.clearWarnIds(rows);
						if (!ids.length) fail("That member has no warnings.");
						await ctx.prisma.moderationCase.deleteMany({ where: { id: { in: ids } } });
						return `Cleared ${ids.length} warning${ids.length === 1 ? "" : "s"}.`;
					},
				},
			],
		},
		{
			id: "active",
			group: "Cases",
			title: "Active punishments",
			commands: ["levelmod mutelist", "levelmod punishlist"],
			gate: modGate,
			restricted: true,
			actions: [
				commandAction({ id: "mutes", label: "Active timeouts", button: "Show", build: () => "levelmod mutelist", mode: "private" }),
				commandAction({ id: "all", label: "All active punishments", button: "Show", build: () => "levelmod punishlist", mode: "private" }),
			],
		},
		{
			id: "channels",
			group: "Channels",
			title: "Channel controls",
			commands: ["mod lock", "mod unlock", "slowmode", "levelmod togglensfw"],
			botPerms: ["ManageChannels"],
			actions: [
				commandAction({
					id: "lock",
					label: "Lock or unlock a channel",
					button: "Apply",
					staff: true, perms: ["ManageChannels"],
					fields: [f.channel("channelId", "Channel", { required: true }), f.select("mode", "Action", { options: [["lock", "Lock"], ["unlock", "Unlock"]], default: "lock" }), reason()],
					build: (v) => `mod ${v.mode} ${chan(v.channelId)}${tail(v)}`,
				}),
				commandAction({
					id: "slowmode",
					label: "Slowmode",
					button: "Set slowmode",
					perms: ["ManageChannels"],
					fields: [f.channel("channelId", "Channel", { required: true }), f.duration("seconds", "Delay between messages", { min: 0, max: 21600, defaultUnit: 1, hint: "0 turns slowmode off. Maximum 6 hours." })],
					build: (v) => `slowmode ${chan(v.channelId)} ${v.seconds || "off"}`,
				}),
				commandAction({
					id: "nsfw",
					label: "Toggle age restriction",
					button: "Toggle",
					gate: modGate,
					fields: [f.channel("channelId", "Channel", { required: true, channelTypes: [0, 2, 5] })],
					build: (v) => `levelmod togglensfw ${chan(v.channelId)}`,
				}),
			],
		},
		{
			id: "purge",
			group: "Channels",
			title: "Delete messages in bulk",
			commands: ["mod purge", "levelmod purgefilter"],
			botPerms: ["ManageMessages"],
			actions: [
				{
					id: "purge",
					label: "Purge messages",
					button: "Purge",
					staff: true, perms: ["ManageMessages"],
					danger: true,
					confirm: "Delete these messages? This cannot be undone.",
					fields: [
						f.channel("channelId", "Channel", { required: true }),
						f.select("how", "Delete", { options: [["count", "A number of recent messages"], ["after", "Everything after a message"]], default: "count" }),
						f.number("count", "Messages", { min: 1, max: 1000, default: 50, showIf: { how: "count" } }),
						f.text("link", "Message link", { required: true, maxLength: 200, showIf: { how: "after" } }),
						f.member("userId", "Only from", { placeholder: "Everyone", anyUser: true }),
					],
					async run(ctx, v) {
						let what = String(v.count);
						if (v.how === "after") {
							const link = builder.parseMessageLink(v.link);
							if (!link || link.channelId !== v.channelId) fail("Paste a message link from the chosen channel.");
							what = link.messageId;
						}
						return ctx.run(`mod purge ${v.userId ? user(v.userId) + " " : ""}${what}`, { channelId: v.channelId, mode: "private" });
					},
				},
				{
					id: "filter",
					label: "Purge by filter",
					button: "Purge matching",
					gate: modGate,
					danger: true,
					confirm: "Delete matching messages? This cannot be undone.",
					fields: [
						f.channel("channelId", "Channel", { required: true }),
						f.select("kind", "Messages that", {
							options: purge.KINDS.map((k) => [k, PURGE_LABELS[k] || k]),
							default: "bots",
						}),
						f.text("text", "Text", { required: true, maxLength: 100, pattern: /^[^"]+$/, patternHint: "Leave quotes out of the text.", showIf: { kind: TEXT_PURGES } }),
						f.number("count", "Up to", { min: 1, max: 1000, default: 50 }),
					],
					run: (ctx, v) => ctx.run(`levelmod purgefilter ${v.kind}${v.text ? ` "${v.text}"` : ""} ${v.count}`, { channelId: v.channelId, mode: "private" }),
				},
			],
		},
		{
			id: "roles",
			group: "Roles",
			title: "Role tools",
			commands: ["levelmod giverole", "levelmod takerole", "levelmod rolemake", "levelmod rolecolor", "levelmod massrole", "levelmod colorpalette", "levelmod nickset"],
			gate: modGate,
			restricted: true,
			botPerms: ["ManageRoles"],
			actions: [
				commandAction({
					id: "assign",
					label: "Give or take a role",
					button: "Apply",
					fields: [target(), f.role("roleId", "Role", { required: true, assignable: true }), f.select("mode", "Action", { options: [["giverole", "Give"], ["takerole", "Take"]], default: "giverole" })],
					build: (v) => `levelmod ${v.mode} ${user(v.userId)} ${role(v.roleId)}`,
				}),
				{
					id: "rolemake",
					label: "Create or update a role",
					description: "If a role with this name exists, it is updated.",
					button: "Save role",
					fields: [
						f.text("name", "Name", { required: true, maxLength: 100 }),
						f.color("color", "Colour", { placeholder: "Default" }),
						f.toggle("hoist", "Show separately in the member list"),
						f.toggle("mentionable", "Allow anyone to mention it"),
					],
					async run(ctx, v) {
						const existing = ctx.guild.roles.cache.find((r) => r.name.toLowerCase() === v.name.toLowerCase());
						const plan = roles.planRoleUpsert({ exists: Boolean(existing), name: v.name, color: v.color ? roles.parseHex(v.color) : undefined, hoist: v.hoist, mentionable: v.mentionable });
						if (plan.error) fail(plan.error);
						const data = { name: plan.name, color: plan.color, hoist: plan.hoist, mentionable: plan.mentionable, reason: `Dashboard rolemake by ${ctx.userId}` };
						if (existing) {
							if (existing.managed || existing.position >= ctx.guild.members.me.roles.highest.position) fail("That role is above Cassie in the hierarchy.");
							await existing.edit(data);
							return `Updated ${plan.name}.`;
						}
						await ctx.guild.roles.create(data);
						return `Created ${plan.name}.`;
					},
				},
				commandAction({
					id: "rolecolor",
					label: "Change a role colour",
					button: "Change colour",
					fields: [f.role("roleId", "Role", { required: true, assignable: true }), f.color("color", "Colour", { required: true })],
					build: (v) => `levelmod rolecolor ${role(v.roleId)} ${v.color}`,
				}),
				{
					id: "massrole",
					label: "Server-wide role",
					description: "Adds or removes one role for every member. Bots are skipped.",
					button: "Apply to everyone",
					danger: true,
					confirm: "Change this role for every member of the server?",
					gate: (ctx) => (ctx.can("ManageRoles") || ctx.modRole ? null : "You need Manage Roles or a moderator role."),
					fields: [f.role("roleId", "Role", { required: true, assignable: true }), f.select("mode", "Action", { options: [["add", "Give to everyone"], ["remove", "Take from everyone"]], default: "add" })],
					async run(ctx, v) {
						const { applyMassRole } = require("../../levelmod/runtime");
						const res = await applyMassRole(ctx.guild, v.roleId, v.mode);
						const message = `${v.mode === "add" ? "Gave the role to" : "Took the role from"} ${res.done} members.`;
						return res.failed ? { message, warning: `${res.failed} members could not be changed.` } : message;
					},
				},
				commandAction({
					id: "palette",
					label: "Create a colour palette",
					description: "Creates any missing colour roles from the chosen palette.",
					button: "Create roles",
					fields: [f.select("palette", "Palette", { options: [["normal", "Normal (20)"], ["pastel", "Pastel (8)"], ["dark", "Dark (8)"]], default: "normal" })],
					build: (v) => `levelmod colorpalette ${v.palette}`,
				}),
				commandAction({
					id: "nick",
					label: "Change a nickname",
					button: "Set nickname",
					fields: [target(), f.text("nick", "Nickname", { maxLength: 32, placeholder: "Leave blank to clear" })],
					build: (v) => `levelmod nickset ${user(v.userId)} ${v.nick || "clear"}`,
				}),
			],
		},
		levelmodForm({
			id: "defaults",
			group: "Settings",
			title: "Punishment defaults",
			commands: ["levelmod bandefault", "levelmod mutedefault", "levelmod modlogstyle"],
			fields: [
				f.duration("banDefaultSeconds", "Default ban length", { min: 0, max: 365 * 86400, hint: "0 means permanent. Used by Ban by user ID." }),
				f.number("banDeleteDays", "Days of messages to delete on ban", { min: 0, max: 7 }),
				f.duration("muteDefaultSeconds", "Default mute length", { min: 1, max: 28 * 86400 }),
				f.channel("modLogChannelId", "Mod log channel", { placeholder: "Not set" }),
				f.select("modLogStyle", "Mod log style", { options: [["embed", "Embed"], ["plain", "Plain text"]] }),
			],
		}),
		{
			id: "staffroles",
			group: "Settings",
			title: "Staff roles",
			commands: ["levelmod modroles", "levelmod dashroles"],
			perms: ["ManageGuild"],
			fields: [
				f.roles("moderator", "Moderator roles", { hint: "Can use the extra moderation tools without Discord moderation permissions." }),
				f.roles("dashboard", "Dashboard manager roles", { hint: "Can open this dashboard and edit settings without Manage Server." }),
			],
			async load(ctx) {
				const rows = await ctx.prisma.levelmodStaffRole.findMany({ where: { guildId: ctx.guildId } });
				const live = (kind) => rows.filter((r) => r.kind === kind && ctx.guild.roles.cache.has(r.roleId)).map((r) => r.roleId);
				return { moderator: live("moderator"), dashboard: live("dashboard") };
			},
			async save(ctx, v) {
				await setStaff(ctx, "moderator", v.moderator);
				await setStaff(ctx, "dashboard", v.dashboard);
			},
		},
	],
};
