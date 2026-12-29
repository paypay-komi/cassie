const { f, fail } = require("../fields");
const { memberName, user, commandAction } = require("../helpers");
const { ensure, levelmodForm } = require("../levelmodShared");
const curve = require("../../levelmod/curve");
const periods = require("../../levelmod/periods");
const defaults = require("../../levelmod/defaults");
const access = require("../../levelmod/access");
const roles = require("../../levelmod/roles");
const levels = require("../../levels");

const lm = (...names) => names.map((n) => `levelmod ${n}`);

function source(prefix, label) {
	return [
		f.number(`${prefix}Min`, `${label} minimum XP`, { min: 0, max: 10000 }),
		f.number(`${prefix}Max`, `${label} maximum XP`, { min: 0, max: 10000 }),
		f.duration(`${prefix}CooldownSec`, `${label} cooldown`, { min: 0, max: 10000, defaultUnit: 1 }),
	];
}
const checkRange = (prefix) => (ctx, v) => {
	if (v[`${prefix}Min`] > v[`${prefix}Max`]) fail("Minimum XP cannot be higher than maximum XP.");
	return v;
};

async function xpGate(ctx) {
	const s = await ensure(ctx);
	return access.xpChangeAllowed({ lockOwnerOnly: s.xpLockOwnerOnly, owner: ctx.isGuildOwner })
		? null
		: "XP changes are locked to the server owner.";
}

async function writeXp(ctx, userId, xp, level) {
	await ctx.prisma.memberXP.upsert({
		where: { guildId_userId: { guildId: ctx.guildId, userId } },
		create: { guildId: ctx.guildId, userId, xp: BigInt(xp), level },
		update: { xp: BigInt(xp), level },
	});
}

function board(id, title, command, rowsFor) {
	return {
		id,
		title,
		group: "Leaderboards",
		commands: [command],
		empty: "Nobody is on this board yet.",
		async items(ctx) {
			const rows = await rowsFor(ctx);
			return rows.map((r, i) => ({ id: r.userId, title: `${i + 1}. ${memberName(ctx, r.userId)}`, meta: r.detail }));
		},
	};
}

module.exports = {
	id: "leveling",
	sections: [
		levelmodForm({
			id: "curve",
			group: "XP rules",
			title: "Level curve",
			description: "How much XP each level needs and how high members can go.",
			commands: lm("curve", "maxlevel", "boostmode"),
			fields: [
				f.select("curve", "Curve", { options: [["legacy", "Legacy (Cassie's original)"], ["linear", "Linear"], ["exponential", "Exponential"], ["flat", "Flat"]] }),
				f.number("curveMultiplier", "Curve multiplier", { min: 0.1, max: 100, float: true, help: "Scales the XP needed for each level." }),
				f.number("maxLevel", "Level cap", { min: 0, max: 1000, hint: "0 means no cap." }),
				f.select("boosterMode", "Multiple boosters", { options: [["stack", "Stack every booster"], ["highest", "Use only the highest"]] }),
			],
		}),
		levelmodForm({
			id: "text",
			group: "XP rules",
			title: "Message XP",
			commands: lm("xpsource", "wordxp", "effort"),
			before: checkRange("text"),
			fields: [
				...source("text", "Message"),
				f.toggle("textPerWord", "Earn XP per word", { hint: "Still limited by the minimum and maximum above." }),
				f.number("textWordXp", "XP per word", { min: 0, max: 100, showIf: { textPerWord: true } }),
				f.toggle("effortEnabled", "Effort bonus", { hint: "Longer messages and pictures earn extra XP." }),
				f.number("effortPerChars", "Characters per extra XP", { min: 10, max: 2000, showIf: { effortEnabled: true } }),
				f.number("effortImageBonus", "Picture bonus", { min: 0, max: 100, unit: "XP", showIf: { effortEnabled: true } }),
			],
		}),
		levelmodForm({
			id: "voice",
			group: "XP rules",
			title: "Voice XP",
			commands: lm("xpsource", "voicescale"),
			before: checkRange("voice"),
			fields: [
				...source("voice", "Voice"),
				f.number("voiceMinMembers", "Minimum members in channel", { min: 1, max: 99 }),
				f.toggle("voiceAntiAfk", "Anti-AFK", { hint: "Reduce XP for muted or deafened members." }),
				f.number("voiceAfkScale", "AFK multiplier", { min: 0, max: 1, float: true, step: 0.05, showIf: { voiceAntiAfk: true } }),
			],
		}),
		levelmodForm({
			id: "reactions",
			group: "XP rules",
			title: "Reaction XP",
			commands: lm("reactionxp", "xpsource"),
			before: (ctx, v) => checkRange("reactionReceived")(ctx, checkRange("reactionGiven")(ctx, v)),
			fields: [f.toggle("reactionXpEnabled", "Award XP for reactions"), ...source("reactionGiven", "Given"), ...source("reactionReceived", "Received")],
		}),
		levelmodForm({
			id: "places",
			group: "XP rules",
			title: "Where XP counts",
			commands: lm("xptoggle", "voteboost", "leavereset"),
			fields: [
				f.toggle("xpThreads", "Threads"),
				f.toggle("xpForums", "Forums"),
				f.toggle("xpTextInVoice", "Text chat in voice channels"),
				f.toggle("xpSlash", "Slash commands"),
				f.toggle("voteBoostEnabled", "Vote booster", { hint: "Members who vote for Cassie get a temporary XP boost." }),
				f.number("voteBoostMultiplier", "Vote boost multiplier", { min: 0.1, max: 100, float: true, showIf: { voteBoostEnabled: true } }),
				f.number("voteBoostMinutes", "Vote boost length", { min: 1, max: 10080, unit: "minutes", showIf: { voteBoostEnabled: true } }),
				f.toggle("resetOnLeave", "Reset XP when a member leaves", { hint: "Voice time and period stats are kept." }),
			],
		}),
		{
			id: "announce",
			group: "Announcements",
			title: "Level-up announcements",
			commands: lm("lvltags", "lvlembed", "lvlimage", "lvltest"),
			perms: ["ManageGuild"],
			fields: [
				f.textarea("levelUpMessage", "Message", {
					maxLength: 1000,
					placeholder: "{user} reached **level {level}**!",
					hint: "Tags: {user} {level} {previous} {next} {needed} and {earned: got {role}}. Leave blank for the default.",
				}),
				f.toggle("levelUpEmbed", "Send as an embed"),
				f.color("levelUpEmbedColor", "Embed colour", { required: true, showIf: { levelUpEmbed: true } }),
				f.toggle("levelUpImage", "Attach a level card image"),
			],
			async load(ctx) {
				const s = await ensure(ctx);
				const config = await ctx.prisma.levelConfig.findUnique({ where: { guildId: ctx.guildId } });
				return {
					levelUpMessage: config?.levelUpMessage || "",
					levelUpEmbed: s.levelUpEmbed,
					levelUpEmbedColor: roles.hexText(s.levelUpEmbedColor),
					levelUpImage: s.levelUpImage,
				};
			},
			async save(ctx, v) {
				await levels.getConfig(ctx.prisma, ctx.guildId);
				await ctx.prisma.levelConfig.update({ where: { guildId: ctx.guildId }, data: { levelUpMessage: v.levelUpMessage } });
				const data = { levelUpEmbed: v.levelUpEmbed, levelUpImage: v.levelUpImage };
				if (v.levelUpEmbedColor) data.levelUpEmbedColor = roles.parseHex(v.levelUpEmbedColor);
				await ensure(ctx);
				await ctx.prisma.levelmodGuild.update({ where: { guildId: ctx.guildId }, data });
			},
			actions: [commandAction({ id: "preview", label: "Preview the announcement", button: "Preview", build: () => "levelmod lvltest", mode: "private" })],
		},
		levelmodForm({
			id: "highlights",
			group: "Announcements",
			title: "Highlights and recognition",
			commands: lm("highlight", "firstplace", "vanity"),
			async note(ctx) {
				const s = await ensure(ctx);
				if (!s.lbPublic || !s.vanitySlug) return null;
				const base = (process.env.BASE_URL || "").replace(/\/$/, "");
				return `Public leaderboard: [${base}/burrow/${s.vanitySlug}](${base}/burrow/${s.vanitySlug})`;
			},
			fields: [
				f.channel("highlightChannelId", "Highlight channel", { placeholder: "Not set" }),
				f.toggle("highlightWeekly", "Post a weekly top 10"),
				f.toggle("highlightMonthly", "Post a monthly top 10"),
				f.role("firstPlaceRoleId", "First-place role", { placeholder: "None", assignable: true, help: "Worn by whoever has the most XP." }),
				f.text("vanitySlug", "Public leaderboard name", { lower: true, maxLength: 32, placeholder: "Off", hint: "3-32 letters, numbers or dashes. Leave blank to turn the public board off." }),
			],
			async before(ctx, v, prev) {
				if ((v.highlightWeekly || v.highlightMonthly) && !v.highlightChannelId) fail("Choose a highlight channel first.");
				if (v.highlightWeekly && !prev.highlightWeekly) v.highlightWeeklyKey = periods.previousWeekKey(new Date());
				if (v.highlightMonthly && !prev.highlightMonthly) v.highlightMonthlyKey = periods.previousMonthKey(new Date());
				if (!v.firstPlaceRoleId) v.firstPlaceUserId = null;
				if (v.vanitySlug) {
					const parsed = defaults.normalizeSlug(v.vanitySlug);
					if (parsed.error) fail(parsed.error);
					const taken = await ctx.prisma.levelmodGuild.findUnique({ where: { vanitySlug: parsed.slug } });
					if (taken && taken.guildId !== ctx.guildId) fail("Another server already uses that name.", 409);
					v.vanitySlug = parsed.slug;
				}
				v.lbPublic = Boolean(v.vanitySlug);
				return v;
			},
		}),
		levelmodForm({
			id: "xplock",
			group: "Member XP",
			title: "Owner lock",
			commands: lm("xplock"),
			guildOwnerOnly: true,
			fields: [f.toggle("xpLockOwnerOnly", "Only the server owner can change XP", { hint: "Covers setting levels, progress and resets." })],
		}),
		{
			id: "memberxp",
			group: "Member XP",
			title: "Change member XP",
			commands: ["levels adjust", ...lm("setlevel", "setprogress", "resetxp")],
			perms: ["ManageGuild"],
			gate: xpGate,
			actions: [
				{
					id: "adjust",
					label: "Add or remove XP",
					button: "Adjust XP",
					fields: [f.member("userId", "Member", { required: true }), f.number("amount", "XP change", { min: -1_000_000_000, max: 1_000_000_000, hint: "Use a negative number to remove XP." })],
					async run(ctx, v) {
						if (!v.amount) fail("Enter a non-zero amount.");
						const m = await levels.getMember(ctx.prisma, ctx.guildId, v.userId);
						let xp = m.xp + BigInt(v.amount);
						if (xp < 0n) xp = 0n;
						const prog = levels.levelFromXp(xp);
						await writeXp(ctx, v.userId, xp, prog.level);
						return `${memberName(ctx, v.userId)} is now level ${prog.level} with ${xp} XP.`;
					},
				},
				{
					id: "setlevel",
					label: "Set level",
					button: "Set level",
					fields: [f.member("userId", "Member", { required: true }), f.number("level", "Level", { min: 0, max: 1000 })],
					async run(ctx, v) {
						const s = await ensure(ctx);
						if (s.maxLevel > 0 && v.level > s.maxLevel) fail(`The server cap is level ${s.maxLevel}.`);
						const xp = curve.xpForExactLevel(s, v.level);
						await writeXp(ctx, v.userId, xp, v.level);
						return `${memberName(ctx, v.userId)} is now level ${v.level} (${xp} XP).`;
					},
				},
				{
					id: "setprogress",
					label: "Set progress within the current level",
					button: "Set progress",
					fields: [f.member("userId", "Member", { required: true }), f.number("progress", "XP into this level", { min: 0, max: 1_000_000_000 })],
					async run(ctx, v) {
						const s = await ensure(ctx);
						const row = await ctx.prisma.memberXP.findUnique({ where: { guildId_userId: { guildId: ctx.guildId, userId: v.userId } } });
						const current = curve.levelFromTotal(s, row ? Number(row.xp) : 0);
						const xp = curve.xpForProgress(s, current.level, v.progress);
						const after = curve.levelFromTotal(s, xp);
						await writeXp(ctx, v.userId, xp, after.level);
						return `${memberName(ctx, v.userId)} is level ${after.level} with ${after.current}/${after.needed} XP.`;
					},
				},
				{
					id: "reset",
					label: "Reset XP",
					button: "Reset XP",
					danger: true,
					confirm: "This sets XP back to zero and cannot be undone.",
					fields: [
						f.select("scope", "Who", { options: [["member", "One member"], ["server", "The whole server"]], default: "member" }),
						f.member("userId", "Member", { required: true, anyUser: true, showIf: { scope: "member" } }),
						f.toggle("keep", "Keep voice, reaction and period stats"),
					],
					async run(ctx, v) {
						const patch = defaults.resetPatch(v.keep);
						const where = v.scope === "server" ? { guildId: ctx.guildId } : { guildId: ctx.guildId, userId: v.userId };
						const res = await ctx.prisma.memberXP.updateMany({ where, data: { xp: 0n, level: 0, ...(patch.clearVoice ? { totalVoiceSec: 0n } : {}) } });
						if (patch.clearMember) {
							await ctx.prisma.levelmodMember.updateMany({
								where,
								data: { weeklyXp: 0n, monthlyXp: 0n, lastWeeklyXp: 0n, lastMonthlyXp: 0n, reactionXpGiven: 0n, reactionXpReceived: 0n, reactionXpTotal: 0n },
							});
						}
						return `Reset XP for ${res.count} member${res.count === 1 ? "" : "s"}.`;
					},
				},
			],
		},
		board("board-all", "All-time XP", "levels leaderboard", async (ctx) =>
			(await ctx.prisma.memberXP.findMany({ where: { guildId: ctx.guildId, xp: { gt: 0 } }, orderBy: { xp: "desc" }, take: 10 })).map((r) => ({
				userId: r.userId,
				detail: `Level ${r.level} · ${r.xp} XP`,
			})),
		),
		board("board-week", "This week", "levelmod weekboard", async (ctx) =>
			periods.rankPeriod(await ctx.prisma.levelmodMember.findMany({ where: { guildId: ctx.guildId } }), periods.weekKey(new Date()), "weekly", 10).map((r) => ({ userId: r.userId, detail: `${r.xp} XP` })),
		),
		board("board-month", "This month", "levelmod monthboard", async (ctx) =>
			periods.rankPeriod(await ctx.prisma.levelmodMember.findMany({ where: { guildId: ctx.guildId } }), periods.monthKey(new Date()), "monthly", 10).map((r) => ({ userId: r.userId, detail: `${r.xp} XP` })),
		),
		board("board-react", "Reaction XP", "levelmod reactboard", async (ctx) =>
			(await ctx.prisma.levelmodMember.findMany({ where: { guildId: ctx.guildId, reactionXpTotal: { gt: 0 } }, orderBy: { reactionXpTotal: "desc" }, take: 10 })).map((r) => ({
				userId: r.userId,
				detail: `${r.reactionXpTotal} reaction XP`,
			})),
		),
		board("board-voice", "Voice time", "levelmod voiceboard", async (ctx) =>
			(await ctx.prisma.memberXP.findMany({ where: { guildId: ctx.guildId, totalVoiceSec: { gt: 0 } }, orderBy: { totalVoiceSec: "desc" }, take: 10 })).map((r) => {
				const n = Number(r.totalVoiceSec);
				return { userId: r.userId, detail: `${Math.floor(n / 3600)}h ${Math.floor((n % 3600) / 60)}m in voice` };
			}),
		),
		{
			id: "rank",
			group: "Leaderboards",
			title: "Member rank",
			commands: ["levels rank"],
			actions: [
				commandAction({
					id: "rank",
					label: "Look up a member's rank",
					button: "Show rank",
					fields: [f.member("userId", "Member", { required: true })],
					build: (v) => `levels rank ${user(v.userId)}`,
					mode: "private",
				}),
			],
		},
	],
};
