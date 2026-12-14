// Prefix hops for c.levelmod. Bunny copy lives here; the rules live in the
// sibling modules so tests can call them without Discord.

const {
	EmbedBuilder,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	PermissionsBitField,
} = require("discord.js");
const { buildMessage, buildPanel } = require("../v2Reply");
const { parseDuration } = require("../duration");
const moderation = require("../moderation");
const levels = require("../levels");
const { PINK, CARROT, ERROR, copy } = require("./theme");
const { sprinkle } = require("./easter");
const award = require("./award");
const curve = require("./curve");
const periods = require("./periods");
const tags = require("./tags");
const purge = require("./purge");
const cases = require("./cases");
const roles = require("./roles");
const builder = require("./builder");
const access = require("./access");
const defaults = require("./defaults");
const { levelCardPng } = require("./image");

function reply(message, text, color = PINK) {
	const body = color === ERROR ? text : sprinkle(text);
	return message.reply(buildMessage(body, color));
}

function flagsOf(member) {
	const has = (flag) => Boolean(member?.permissions?.has?.(flag));
	const F = PermissionsBitField.Flags;
	return {
		admin: has(F.Administrator),
		manageGuild: has(F.ManageGuild),
		moderate: has(F.ModerateMembers),
		ban: has(F.BanMembers),
		manageMessages: has(F.ManageMessages),
		manageRoles: has(F.ManageRoles),
	};
}

function roleIdsOf(member) {
	if (!member?.roles?.cache?.keys) return [];
	return [...member.roles.cache.keys()];
}

async function open(message, kind) {
	if (!message.guild) {
		await reply(message, copy.noGuild, ERROR);
		return null;
	}
	const prisma = message.client?.db?.prisma;
	if (!prisma?.levelmodGuild) {
		await reply(message, "🐰 The burrow shelf isn't ready yet. The levelmod tables need a migration before these hops work.", ERROR);
		return null;
	}
	if (kind === "public") return { prisma, owner: message.guild.ownerId === message.author.id };
	const owner = message.guild.ownerId === message.author.id;
	const flags = flagsOf(message.member);
	const roleIds = roleIdsOf(message.member);
	const staffRows = await prisma.levelmodStaffRole.findMany({ where: { guildId: message.guild.id } }).catch(() => []);
	const staff = access.splitStaff(staffRows);
	const ctx = { prisma, owner, flags, roleIds, staff };
	if (kind === "settings" && !access.canEditSettings({
		owner, admin: flags.admin, manageGuild: flags.manageGuild, roleIds, dashboardRoleIds: staff.dashboard,
	})) {
		await reply(message, copy.denied, ERROR);
		return null;
	}
	if (kind === "mod" && !access.canModerate({
		owner,
		admin: flags.admin,
		moderate: flags.moderate,
		ban: flags.ban,
		manageMessages: flags.manageMessages,
		manageRoles: flags.manageRoles,
		roleIds,
		staffRoleIds: staff.moderator,
	})) {
		await reply(message, copy.denied, ERROR);
		return null;
	}
	if (kind === "messages") {
		const ok = owner || flags.admin || flags.manageGuild || flags.manageMessages
			|| access.memberHasRole(roleIds, staff.dashboard)
			|| access.memberHasRole(roleIds, staff.moderator);
		if (!ok) {
			await reply(message, copy.denied, ERROR);
			return null;
		}
	}
	return ctx;
}

async function ensure(prisma, guildId) {
	return prisma.levelmodGuild.upsert({
		where: { guildId },
		create: { guildId },
		update: {},
	});
}

async function lockedSettings(message, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	if (!access.xpChangeAllowed({ lockOwnerOnly: settings.xpLockOwnerOnly, owner: ctx.owner })) {
		await reply(message, copy.ownerLock, ERROR);
		return null;
	}
	return settings;
}

function userIdFrom(message, args) {
	const mentioned = message.mentions?.users?.first?.();
	if (mentioned) return mentioned.id;
	return (args || []).find((arg) => /^\d{17,20}$/.test(arg)) || null;
}

function roleFrom(message) {
	return message.mentions?.roles?.first?.() || null;
}

function memberFrom(message) {
	return message.mentions?.members?.first?.() || null;
}

async function nameOf(message, userId) {
	const user = await message.client.users.fetch(userId).catch(() => null);
	return user ? user.username : `<@${userId}>`;
}

function onOffText(value) {
	return value ? "on" : "off";
}

async function showBoard(message, title, rows, detail) {
	const lines = periods.formatBoard(`🐰 ${title}`, rows.map((row) => ({
		userId: row.userId,
		xp: detail ? detail(row) : (typeof row.xp === "bigint" ? row.xp.toString() : String(row.xp)),
	})), (row) => `<@${row.userId}>`);
	return reply(message, lines, CARROT);
}

async function reactionxp(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const toggle = award.parseOnOff(args[0]);
	if (toggle === null) {
		return reply(message, `## 🐰 Reaction hops\nGiving or receiving a reaction can drop a few hops.\n**Right now:** ${onOffText(settings.reactionXpEnabled)}\nTurn it with \`reactionxp on\` or \`reactionxp off\`. Ranges live on \`xpsource\`.`);
	}
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { reactionXpEnabled: toggle } });
	return reply(message, `🥕 Reaction hops are **${onOffText(toggle)}**. A paw on a message can earn a nibble, and so can the bunny who posted it.`);
}

async function curveCmd(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const kind = award.parseCurve(args[0]);
	if (!kind) {
		return reply(message, `## 🐰 Hop curve\n**Now:** ${settings.curve} × ${settings.curveMultiplier}\nPick \`legacy\`, \`linear\`, \`exponential\`, or \`flat\`, then an optional multiplier.\nExample: \`curve linear 1.5\``);
	}
	const data = { curve: kind };
	if (args[1] != null) {
		const mult = award.clampMultiplier(args[1]);
		if (mult === null) return reply(message, "🥕 Multipliers stay between 0.1 and 100.", ERROR);
		data.curveMultiplier = mult;
	}
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data });
	return reply(message, `🐰 Hop curve is **${kind}**${data.curveMultiplier ? ` × ${data.curveMultiplier}` : ""}. Legacy still matches Cassie's old hill.`);
}

async function maxlevel(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	if (!args[0]) return reply(message, `## 🐰 Level cap\n**Now:** ${settings.maxLevel || "no cap"}\nSet \`maxlevel 50\` or \`maxlevel off\`.`);
	if (["off", "0", "none"].includes(args[0].toLowerCase())) {
		await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { maxLevel: 0 } });
		return reply(message, "🥕 The cap is off. Bunnies can keep hopping.");
	}
	const n = Number(args[0]);
	if (!Number.isInteger(n) || n < 1 || n > 1000) return reply(message, "🐰 The cap has to be a whole number from 1 to 1000.", ERROR);
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { maxLevel: n } });
	return reply(message, `🥕 Hops stop at level **${n}**.`);
}

async function xpsource(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const source = (args[0] || "").toLowerCase();
	if (!source) {
		return reply(message, [
			"## 🐰 XP sources",
			`**Text:** ${settings.textMin}–${settings.textMax} every ${settings.textCooldownSec}s`,
			`**Reaction given:** ${settings.reactionGivenMin}–${settings.reactionGivenMax} / ${settings.reactionGivenCooldownSec}s`,
			`**Reaction received:** ${settings.reactionReceivedMin}–${settings.reactionReceivedMax} / ${settings.reactionReceivedCooldownSec}s`,
			`**Voice:** ${settings.voiceMin}–${settings.voiceMax} every ${settings.voiceCooldownSec}s`,
			"Examples: `xpsource text 10 20 45` · `xpsource reaction given 1 3 30` · `xpsource voice 4 8 60`",
		].join("\n"));
	}
	const nums = args.slice(source === "reaction" ? 2 : 1).map(Number);
	if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 10000)) {
		return reply(message, "🥕 Use whole numbers from 0 to 10000: min, max, then cooldown seconds.", ERROR);
	}
	let data;
	if (source === "text") data = { textMin: nums[0], textMax: nums[1], textCooldownSec: nums[2] };
	else if (source === "voice") data = { voiceMin: nums[0], voiceMax: nums[1], voiceCooldownSec: nums[2] };
	else if (source === "reaction" && args[1] === "given") {
		data = { reactionGivenMin: nums[0], reactionGivenMax: nums[1], reactionGivenCooldownSec: nums[2] };
	} else if (source === "reaction" && args[1] === "received") {
		data = { reactionReceivedMin: nums[0], reactionReceivedMax: nums[1], reactionReceivedCooldownSec: nums[2] };
	}
	if (!data || nums.length < 3) return reply(message, "🐰 I need a source plus min, max, and cooldown. Try `xpsource text 15 25 60`.", ERROR);
	if (data.textMin > data.textMax || data.voiceMin > data.voiceMax || data.reactionGivenMin > data.reactionGivenMax || data.reactionReceivedMin > data.reactionReceivedMax) {
		return reply(message, "🥕 Min can't be higher than max.", ERROR);
	}
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data });
	return reply(message, "🐰 That source's nibbles and cooldown are tucked in.");
}

async function wordxp(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const toggle = award.parseOnOff(args[0]);
	if (toggle === null) return reply(message, `## 🐰 Per-word hops\n**Now:** ${onOffText(settings.textPerWord)} (${settings.textWordXp} per word)\n\`wordxp on 1\` or \`wordxp off\`.`);
	const data = { textPerWord: toggle };
	if (args[1] != null) {
		const n = Number(args[1]);
		if (!Number.isInteger(n) || n < 0 || n > 100) return reply(message, "🥕 Hops per word should be a whole number from 0 to 100.", ERROR);
		data.textWordXp = n;
	}
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data });
	return reply(message, `🐰 Per-word hops are **${onOffText(toggle)}**. Longer notes can mean more nibbles, still clamped by the text min and max.`);
}

async function effort(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const toggle = award.parseOnOff(args[0]);
	if (toggle === null) {
		return reply(message, `## 🐰 Effort booster\nLonger messages and pictures earn extra hops.\n**Now:** ${onOffText(settings.effortEnabled)} · 1 hop per ${settings.effortPerChars} characters · +${settings.effortImageBonus} for a picture\n\`effort on 50 5\``);
	}
	const data = { effortEnabled: toggle };
	if (args[1] != null) {
		const n = Number(args[1]);
		if (!Number.isInteger(n) || n < 10 || n > 2000) return reply(message, "🥕 Characters per extra hop should be 10–2000.", ERROR);
		data.effortPerChars = n;
	}
	if (args[2] != null) {
		const n = Number(args[2]);
		if (!Number.isInteger(n) || n < 0 || n > 100) return reply(message, "🥕 The picture bonus should be 0–100.", ERROR);
		data.effortImageBonus = n;
	}
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data });
	return reply(message, `🐰 Effort booster is **${onOffText(toggle)}**. A long letter or a picture can earn a bigger nibble.`);
}

async function voteboost(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const toggle = award.parseOnOff(args[0]);
	if (toggle === null) {
		return reply(message, `## 🐰 Vote booster\nAfter someone votes for Cassie, their hops get a temporary boost.\n**Now:** ${onOffText(settings.voteBoostEnabled)} × ${settings.voteBoostMultiplier} for ${settings.voteBoostMinutes} minutes\n\`voteboost on 1.5 60\``);
	}
	const data = { voteBoostEnabled: toggle };
	if (args[1] != null) {
		const mult = award.clampMultiplier(args[1]);
		if (mult === null) return reply(message, "🥕 The boost multiplier stays between 0.1 and 100.", ERROR);
		data.voteBoostMultiplier = mult;
	}
	if (args[2] != null) {
		const n = Number(args[2]);
		if (!Number.isInteger(n) || n < 1 || n > 10080) return reply(message, "🥕 Minutes should be a whole number from 1 to 10080.", ERROR);
		data.voteBoostMinutes = n;
	}
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data });
	return reply(message, `🥕 Vote booster is **${onOffText(toggle)}**. A vote leaves a little extra hop energy for a while.`);
}

async function voicescale(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	if (!args[0]) {
		return reply(message, `## 🐰 Voice hops\n**Minimum bunnies in the channel:** ${settings.voiceMinMembers}\n**Anti-AFK:** ${onOffText(settings.voiceAntiAfk)} (muted or deafened hops scale to ${settings.voiceAfkScale})\n\`voicescale 2 afk on 0.25\``);
	}
	const data = {};
	const members = Number(args[0]);
	if (!Number.isInteger(members) || members < 1 || members > 99) return reply(message, "🐰 Minimum members should be 1–99.", ERROR);
	data.voiceMinMembers = members;
	const afkAt = args.indexOf("afk");
	if (afkAt >= 0) {
		const toggle = award.parseOnOff(args[afkAt + 1]);
		if (toggle === null) return reply(message, "🥕 After `afk`, say on or off.", ERROR);
		data.voiceAntiAfk = toggle;
		if (args[afkAt + 2] != null) {
			const scale = Number(args[afkAt + 2]);
			if (!Number.isFinite(scale) || scale < 0 || scale > 1) return reply(message, "🥕 AFK scale should be between 0 and 1.", ERROR);
			data.voiceAfkScale = scale;
		}
	}
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data });
	return reply(message, `🐰 Voice hops need **${data.voiceMinMembers}** bunnies in the channel.${data.voiceAntiAfk === undefined ? "" : ` Anti-AFK is **${onOffText(data.voiceAntiAfk)}**.`}`);
}

async function xptoggle(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const map = { threads: "xpThreads", forums: "xpForums", forum: "xpForums", voice: "xpTextInVoice", slash: "xpSlash" };
	if (!args[0]) {
		return reply(message, `## 🐰 Where hops land\nThreads: ${onOffText(settings.xpThreads)}\nForums: ${onOffText(settings.xpForums)}\nText in voice: ${onOffText(settings.xpTextInVoice)}\nSlash commands: ${onOffText(settings.xpSlash)}\n\`xptoggle threads off\``);
	}
	const field = map[args[0].toLowerCase()];
	const toggle = award.parseOnOff(args[1]);
	if (!field || toggle === null) return reply(message, "🥕 Use `xptoggle threads|forums|voice|slash on|off`.", ERROR);
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { [field]: toggle } });
	return reply(message, `🐰 **${args[0].toLowerCase()}** hops are **${onOffText(toggle)}**.`);
}

async function boostmode(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const mode = (args[0] || "").toLowerCase();
	if (mode !== "stack" && mode !== "highest") {
		return reply(message, `## 🐰 Booster mixing\n**Now:** ${settings.boosterMode}\n\`boostmode stack\` multiplies them. \`boostmode highest\` keeps only the biggest one.`);
	}
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { boosterMode: mode } });
	return reply(message, mode === "stack"
		? "🥕 Boosters stack. Every carrot multiplier counts."
		: "🐰 Only the highest booster counts. The others wait in the grass.");
}

async function weekboard(message, _args, ctx) {
	const key = periods.weekKey(new Date());
	const members = await ctx.prisma.levelmodMember.findMany({ where: { guildId: message.guild.id } });
	const rows = periods.rankPeriod(members, key, "weekly", 10);
	return showBoard(message, `Weekly burrow board · ${key}`, rows, (row) => `${row.xp.toString()} hops`);
}

async function monthboard(message, _args, ctx) {
	const key = periods.monthKey(new Date());
	const members = await ctx.prisma.levelmodMember.findMany({ where: { guildId: message.guild.id } });
	const rows = periods.rankPeriod(members, key, "monthly", 10);
	return showBoard(message, `Monthly burrow board · ${key}`, rows, (row) => `${row.xp.toString()} hops`);
}

async function reactboard(message, _args, ctx) {
	const rows = await ctx.prisma.levelmodMember.findMany({
		where: { guildId: message.guild.id, reactionXpTotal: { gt: 0 } },
		orderBy: { reactionXpTotal: "desc" },
		take: 10,
	});
	return showBoard(message, "Reaction hop board", rows.map((row) => ({
		userId: row.userId,
		xp: row.reactionXpTotal,
	})), (row) => `${row.xp.toString()} reaction hops`);
}

function voiceDetail(seconds) {
	const n = Number(seconds || 0);
	const h = Math.floor(n / 3600);
	const m = Math.floor((n % 3600) / 60);
	return h ? `${h}h ${m}m in voice` : `${m}m in voice`;
}

async function voiceboard(message, _args, ctx) {
	const rows = await ctx.prisma.memberXP.findMany({
		where: { guildId: message.guild.id, totalVoiceSec: { gt: 0 } },
		orderBy: { totalVoiceSec: "desc" },
		take: 10,
	});
	return showBoard(message, "Voice-time burrow board", rows.map((row) => ({
		userId: row.userId,
		xp: row.totalVoiceSec,
	})), (row) => voiceDetail(row.xp));
}

async function highlight(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const which = (args[0] || "").toLowerCase();
	if (!which) {
		const ch = settings.highlightChannelId ? `<#${settings.highlightChannelId}>` : "not set";
		return reply(message, `## 🐰 Auto highlights\nChannel: ${ch}\nWeekly: ${onOffText(settings.highlightWeekly)}\nMonthly: ${onOffText(settings.highlightMonthly)}\n\`highlight channel #burrow\` · \`highlight weekly on\` · \`highlight monthly off\``);
	}
	if (which === "channel") {
		if (["off", "clear"].includes((args[1] || "").toLowerCase())) {
			await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { highlightChannelId: null } });
			return reply(message, "🥕 Highlight channel cleared.");
		}
		const channel = message.mentions?.channels?.first?.();
		if (!channel) return reply(message, "🐰 Mention a channel, like `highlight channel #burrow`.", ERROR);
		await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { highlightChannelId: channel.id } });
		return reply(message, `🥕 Weekly and monthly top-10 hops will land in ${channel}.`);
	}
	if (which !== "weekly" && which !== "monthly") return reply(message, "🥕 Use weekly, monthly, or channel.", ERROR);
	const toggle = award.parseOnOff(args[1]);
	if (toggle === null) return reply(message, "🐰 Say on or off.", ERROR);
	const data = which === "weekly" ? { highlightWeekly: toggle } : { highlightMonthly: toggle };
	if (toggle && which === "weekly") data.highlightWeeklyKey = periods.previousWeekKey(new Date());
	if (toggle && which === "monthly") data.highlightMonthlyKey = periods.previousMonthKey(new Date());
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data });
	return reply(message, `🐰 **${which}** highlights are **${onOffText(toggle)}**. The next board posts when that period ends.`);
}

async function vanity(message, args, ctx) {
	await ensure(ctx.prisma, message.guild.id);
	if (!args[0] || args[0].toLowerCase() === "off") {
		if (!args[0]) {
			const settings = await ctx.prisma.levelmodGuild.findUnique({ where: { guildId: message.guild.id } });
			return reply(message, `## 🐰 Public burrow board\n**Slug:** ${settings.vanitySlug || "not set"}\n**Public:** ${onOffText(settings.lbPublic)}\n\`vanity carrot-patch\` or \`vanity off\``);
		}
		await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { vanitySlug: null, lbPublic: false } });
		return reply(message, "🥕 The public board is back in the burrow. The vanity link is off.");
	}
	const parsed = defaults.normalizeSlug(args[0]);
	if (parsed.error) return reply(message, `🐰 ${parsed.error}`, ERROR);
	const taken = await ctx.prisma.levelmodGuild.findUnique({ where: { vanitySlug: parsed.slug } }).catch(() => null);
	if (taken && taken.guildId !== message.guild.id) return reply(message, "🥕 Another burrow already nibbled that name.", ERROR);
	await ctx.prisma.levelmodGuild.update({
		where: { guildId: message.guild.id },
		data: { vanitySlug: parsed.slug, lbPublic: true },
	});
	return reply(message, `🐰 Public board is up at \`/burrow/${parsed.slug}\`. Anyone can peek. No sign-in.`);
}

async function firstplace(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	if (!args[0]) {
		return reply(message, `## 🐰 First-place role\nThe top hop-holder wears this role.\n**Now:** ${settings.firstPlaceRoleId ? `<@&${settings.firstPlaceRoleId}>` : "not set"}\n\`firstplace @Role\` or \`firstplace off\``);
	}
	if (["off", "clear"].includes(args[0].toLowerCase())) {
		await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { firstPlaceRoleId: null, firstPlaceUserId: null } });
		return reply(message, "🥕 The first-place ribbon is put away.");
	}
	const role = roleFrom(message);
	if (!role) return reply(message, "🐰 Mention a role to pin on the leading bunny.", ERROR);
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { firstPlaceRoleId: role.id } });
	return reply(message, `🥕 ${role} will hop onto whoever is in first, and hop off when they aren't.`);
}

async function leavereset(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const toggle = award.parseOnOff(args[0]);
	if (toggle === null) return reply(message, `## 🐰 Reset hops on leave\n**Now:** ${onOffText(settings.resetOnLeave)}\n\`leavereset on\` clears XP when a bunny leaves. Voice time and period stats stay.`);
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { resetOnLeave: toggle } });
	return reply(message, `🐰 Leave-reset is **${onOffText(toggle)}**.`);
}

async function setlevel(message, args, ctx) {
	const settings = await lockedSettings(message, ctx);
	if (!settings) return;
	const userId = userIdFrom(message, args);
	const level = Number(args[args.length - 1]);
	if (!userId || !Number.isInteger(level) || level < 0 || level > 1000) {
		return reply(message, "🥕 Use `setlevel @bunny 10`.", ERROR);
	}
	if (settings.maxLevel > 0 && level > settings.maxLevel) {
		return reply(message, `🐰 The burrow cap is level ${settings.maxLevel}.`, ERROR);
	}
	const xp = curve.xpForExactLevel(settings, level);
	await ctx.prisma.memberXP.upsert({
		where: { guildId_userId: { guildId: message.guild.id, userId } },
		create: { guildId: message.guild.id, userId, xp: BigInt(xp), level },
		update: { xp: BigInt(xp), level },
	});
	return reply(message, `🐰 <@${userId}> is now level **${level}** (${xp} hops).`);
}

async function setprogress(message, args, ctx) {
	const settings = await lockedSettings(message, ctx);
	if (!settings) return;
	const userId = userIdFrom(message, args);
	const progress = Number(args[args.length - 1]);
	if (!userId || !Number.isInteger(progress) || progress < 0) return reply(message, "🥕 Use `setprogress @bunny 40`.", ERROR);
	const row = await ctx.prisma.memberXP.findUnique({ where: { guildId_userId: { guildId: message.guild.id, userId } } });
	const current = curve.levelFromTotal(settings, row ? Number(row.xp) : 0);
	const xp = curve.xpForProgress(settings, current.level, progress);
	const after = curve.levelFromTotal(settings, xp);
	await ctx.prisma.memberXP.upsert({
		where: { guildId_userId: { guildId: message.guild.id, userId } },
		create: { guildId: message.guild.id, userId, xp: BigInt(xp), level: after.level },
		update: { xp: BigInt(xp), level: after.level },
	});
	return reply(message, `🥕 <@${userId}> is level **${after.level}** with **${after.current}** / ${after.needed} hops toward the next one.`);
}

async function resetxp(message, args, ctx) {
	const settings = await lockedSettings(message, ctx);
	if (!settings) return;
	const keep = args.some((arg) => arg.toLowerCase() === "keep");
	const server = ["server", "all", "guild"].includes((args[0] || "").toLowerCase());
	const patch = defaults.resetPatch(keep);
	const xpData = { xp: 0n, level: 0, ...(patch.clearVoice ? { totalVoiceSec: 0n } : {}) };
	const memberData = {
		weeklyXp: 0n, monthlyXp: 0n, lastWeeklyXp: 0n, lastMonthlyXp: 0n,
		reactionXpGiven: 0n, reactionXpReceived: 0n, reactionXpTotal: 0n,
	};
	if (server) {
		await ctx.prisma.memberXP.updateMany({ where: { guildId: message.guild.id }, data: xpData });
		if (patch.clearMember) {
			await ctx.prisma.levelmodMember.updateMany({ where: { guildId: message.guild.id }, data: memberData });
		}
		return reply(message, keep
			? "🐰 Every bunny is back at 0 hops. Their stats are still in the burrow."
			: "🥕 The whole burrow's hops and stats were swept clean.");
	}
	const userId = userIdFrom(message, args);
	if (!userId) return reply(message, "🥕 Use `resetxp @bunny`, `resetxp @bunny keep`, `resetxp server`, or `resetxp server keep`.", ERROR);
	await ctx.prisma.memberXP.updateMany({ where: { guildId: message.guild.id, userId }, data: xpData });
	if (patch.clearMember) {
		await ctx.prisma.levelmodMember.updateMany({ where: { guildId: message.guild.id, userId }, data: memberData });
	}
	return reply(message, keep
		? `🐰 <@${userId}> is back at 0 hops. Their stats stayed.`
		: `🥕 <@${userId}>'s hops and stats were swept.`);
}

async function xplock(message, args, ctx) {
	if (!ctx.owner) return reply(message, "🐰 Only the burrow owner can lock or unlock XP changes.", ERROR);
	const settings = await ensure(ctx.prisma, message.guild.id);
	const toggle = award.parseOnOff(args[0]);
	if (toggle === null) return reply(message, `## 🐰 Owner lock\nWhen this is on, only the owner can set levels, set progress, or reset hops.\n**Now:** ${onOffText(settings.xpLockOwnerOnly)}\n\`xplock on\``);
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { xpLockOwnerOnly: toggle } });
	return reply(message, `🥕 Owner lock is **${onOffText(toggle)}**.`);
}

async function lvltags(message, args, ctx) {
	await ensure(ctx.prisma, message.guild.id);
	if (!args.length) {
		return reply(message, [
			"## 🐰 Level-up tags",
			"`{user}` `{level}` `{previous}` `{next}` `{needed}`",
			"`{earned: they received {role}!}` prints only when a reward role lands.",
			"Example: `lvltags {user} hopped from {previous} to {level}. {needed} hops to the next burrow. {earned:Ribbon: {role}}`",
			"`lvltags reset` puts the old line back.",
		].join("\n"));
	}
	const value = args.join(" ").trim();
	if (["reset", "off", "clear"].includes(value.toLowerCase())) {
		await ctx.prisma.levelConfig.upsert({
			where: { guildId: message.guild.id },
			create: { guildId: message.guild.id, levelUpMessage: null },
			update: { levelUpMessage: null },
		});
		return reply(message, "🥕 Level-up line reset.");
	}
	if (value.length > 1000) return reply(message, "🐰 That line is over 1000 characters.", ERROR);
	await levels.getConfig(ctx.prisma, message.guild.id);
	await ctx.prisma.levelConfig.update({
		where: { guildId: message.guild.id },
		data: { levelUpMessage: value },
	});
	return reply(message, "🐰 Level-up line saved. The extra tags show up when that announcement hops out.");
}

async function lvlimage(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const toggle = award.parseOnOff(args[0]);
	if (toggle === null) return reply(message, `## 🐰 Level-up card\n**Now:** ${onOffText(settings.levelUpImage)}\n\`lvlimage on\` attaches a pink hop card.`);
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { levelUpImage: toggle } });
	return reply(message, `🥕 Level-up cards are **${onOffText(toggle)}**.`);
}

async function lvlembed(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	const toggle = award.parseOnOff(args[0]);
	if (toggle === null) return reply(message, `## 🐰 Level-up embed\n**Now:** ${onOffText(settings.levelUpEmbed)}\n\`lvlembed on #F4A7C3\``);
	const data = { levelUpEmbed: toggle };
	const hex = args.map(roles.parseHex).find((n) => n !== null);
	if (args[1] && hex === undefined) return reply(message, "🥕 That colour needs a hex like #F4A7C3.", ERROR);
	if (hex != null) data.levelUpEmbedColor = hex;
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data });
	return reply(message, `🐰 Level-up embeds are **${onOffText(toggle)}**.`);
}

async function previewPayload(message, settings) {
	const row = await message.client.db.prisma.memberXP.findUnique({
		where: { guildId_userId: { guildId: message.guild.id, userId: message.author.id } },
	}).catch(() => null);
	const progress = curve.levelFromTotal(settings || { curve: "legacy" }, row ? Number(row.xp) : 0);
	const config = await levels.getConfig(message.client.db.prisma, message.guild.id).catch(() => null);
	const template = config?.levelUpMessage || "{user} reached **level {level}**! 🐰";
	const vars = {
		user: `<@${message.author.id}>`,
		level: String(progress.level),
		previous: String(Math.max(0, progress.level - 1)),
		next: progress.needed === 0 ? "max" : String(progress.level + 1),
		needed: String(progress.needed),
		role: "Burrow Ribbon",
		earned: false,
	};
	const text = sprinkle(tags.renderTags(template, vars));
	let image = null;
	if (settings?.levelUpImage) {
		image = await levelCardPng({
			name: message.member?.displayName || message.author.username,
			level: progress.level,
			current: progress.current,
			needed: progress.needed || 1,
		}).catch(() => null);
	}
	const { buildLevelUpPayload } = require("./announce");
	return buildLevelUpPayload({
		settings: settings || {},
		template: text,
		vars,
		image,
	});
}

async function lvltest(message, _args, ctx) {
	const settings = await ctx.prisma.levelmodGuild.findUnique({ where: { guildId: message.guild.id } }).catch(() => null);
	const payload = await previewPayload(message, settings);
	const row = new ActionRowBuilder().addComponents(
		new ButtonBuilder().setCustomId("levelmod:lvltest").setLabel("Thump a test hop").setStyle(ButtonStyle.Secondary),
	);
	const note = "Press the button to hop this preview again. It doesn't change anyone's level.";
	if (payload.embeds) {
		return message.reply({ ...payload, components: [row], content: note });
	}
	return message.reply(buildPanel(`${payload.content}\n-# ${note}`, [row], { color: PINK, users: [message.author.id] }));
}

async function logCase(message, modCase, type, targetId, reason, duration) {
	await moderation.sendInvoke(message.client, message.guild, {
		command: type,
		moderator: message.member,
		targetUser: { id: targetId, tag: targetId, send: async () => { throw new Error("skip dm"); } },
		reason,
		duration,
		caseNumber: modCase.caseNumber,
		channel: message.channel,
	}).catch(() => {});
}

async function forceban(message, args, ctx) {
	const userId = args[0];
	if (!/^\d{17,20}$/.test(userId || "")) return reply(message, "🥕 Use `forceban <user id> [length] [reason]`. They don't have to be in the burrow.", ERROR);
	const settings = await ensure(ctx.prisma, message.guild.id);
	let reasonStart = 1;
	let explicit = null;
	if (args[1] && parseDuration(args[1])) {
		explicit = parseDuration(args[1]);
		reasonStart = 2;
	}
	const ban = defaults.resolveBanOptions(settings, explicit == null ? {} : { seconds: explicit });
	const reason = args.slice(reasonStart).join(" ") || "No reason provided";
	try {
		await message.guild.members.ban(userId, {
			deleteMessageSeconds: ban.deleteMessageSeconds,
			reason: `${message.author.tag}: ${reason}`,
		});
	} catch (err) {
		return reply(message, `🐰 I couldn't ban that id. ${err.message}`, ERROR);
	}
	if (ban.temporary) {
		await ctx.prisma.levelmodTempBan.upsert({
			where: { guildId_userId: { guildId: message.guild.id, userId } },
			create: { guildId: message.guild.id, userId, unbanAt: new Date(Date.now() + ban.seconds * 1000), reason },
			update: { unbanAt: new Date(Date.now() + ban.seconds * 1000), reason },
		});
	}
	const modCase = await moderation.createCase({
		prisma: ctx.prisma, guildId: message.guild.id, moderatorId: message.author.id, targetId: userId, type: "ban", reason, duration: ban.seconds || null,
	});
	await logCase(message, modCase, "ban", userId, reason, ban.seconds || null);
	const length = ban.temporary ? ` for ${moderation.formatDuration(ban.seconds)}` : "";
	return reply(message, `🥕 Banned \`${userId}\`${length}. Case #${modCase.caseNumber}. Delete days: ${ban.deleteDays}.`);
}

async function unwarn(message, args, ctx) {
	const userId = userIdFrom(message, args);
	if (!userId) return reply(message, "🐰 Mention a bunny, and optionally a case number. `unwarn @bunny 12`", ERROR);
	const caseArg = args.find((arg) => /^\d{1,6}$/.test(arg));
	const rows = await ctx.prisma.moderationCase.findMany({ where: { guildId: message.guild.id, targetId: userId } });
	const picked = cases.pickWarn(rows, caseArg ? Number(caseArg) : null);
	if (!picked) return reply(message, "🥕 No warning case matched that.", ERROR);
	await ctx.prisma.moderationCase.delete({ where: { id: picked.id } });
	return reply(message, `🐰 Removed warning case **#${picked.caseNumber}** for <@${userId}>.`);
}

async function clearwarns(message, args, ctx) {
	const userId = userIdFrom(message, args);
	if (!userId) return reply(message, "🥕 Mention whose warnings to sweep. `clearwarns @bunny`", ERROR);
	const rows = await ctx.prisma.moderationCase.findMany({ where: { guildId: message.guild.id, targetId: userId } });
	const ids = cases.clearWarnIds(rows);
	if (!ids.length) return reply(message, "🐰 That bunny has no warning cases.", ERROR);
	await ctx.prisma.moderationCase.deleteMany({ where: { id: { in: ids } } });
	return reply(message, `🥕 Swept **${ids.length}** warning${ids.length === 1 ? "" : "s"} for <@${userId}>.`);
}

async function caseedit(message, args, ctx) {
	const num = Number(args[0]);
	if (!Number.isInteger(num) || num < 1) return reply(message, "🐰 Use `caseedit <number> <new reason>` or `caseedit <number> delete`.", ERROR);
	const existing = await ctx.prisma.moderationCase.findUnique({
		where: { guildId_caseNumber: { guildId: message.guild.id, caseNumber: num } },
	});
	if (!existing) return reply(message, `🥕 No case #${num} in this burrow.`, ERROR);
	const plan = cases.planCaseChange({
		op: (args[1] || "").toLowerCase() === "delete" ? "delete" : "edit",
		reason: (args[1] || "").toLowerCase() === "delete" ? "" : args.slice(1).join(" "),
	});
	if (plan.error) return reply(message, `🐰 ${plan.error}`, ERROR);
	if (plan.action === "delete") {
		await ctx.prisma.moderationCase.delete({ where: { id: existing.id } });
		await ctx.prisma.levelmodCaseExtra.upsert({
			where: { guildId_caseNumber: { guildId: message.guild.id, caseNumber: num } },
			create: { guildId: message.guild.id, caseNumber: num, deleted: true },
			update: { deleted: true },
		}).catch(() => {});
		return reply(message, `🥕 Case #${num} was swept out of the burrow.`);
	}
	await ctx.prisma.moderationCase.update({ where: { id: existing.id }, data: { reason: plan.reason } });
	return reply(message, `🐰 Case #${num} now says: ${plan.reason}`);
}

async function mutelist(message, _args, ctx) {
	const fetched = await message.guild.members.fetch().catch(() => null);
	if (!fetched) return reply(message, "🐰 I couldn't read the member list.", ERROR);
	const rows = cases.activeMutes([...fetched.values()].map((member) => ({
		userId: member.id,
		communicationDisabledUntil: member.communicationDisabledUntilTimestamp || 0,
	})), Date.now());
	if (!rows.length) return reply(message, "🥕 No active mutes. The burrow is chatty.");
	const lines = ["## 🐰 Active mutes", ...rows.slice(0, 20).map((row) => `• <@${row.userId}> until <t:${Math.floor(row.communicationDisabledUntil / 1000)}:R>`)];
	if (rows.length > 20) lines.push(`-# and ${rows.length - 20} more`);
	return reply(message, lines.join("\n"));
}

async function punishlist(message, _args, ctx) {
	const fetched = await message.guild.members.fetch().catch(() => message.guild.members.cache);
	const mutes = [...fetched.values()].map((member) => ({
		userId: member.id,
		communicationDisabledUntil: member.communicationDisabledUntilTimestamp || 0,
	}));
	const jail = await ctx.prisma.jailConfig.findUnique({ where: { guildId: message.guild.id } }).catch(() => null);
	const jailed = jail?.roleId
		? [...fetched.values()].filter((member) => member.roles?.cache?.has?.(jail.roleId)).map((member) => ({ userId: member.id }))
		: [];
	const tempBans = await ctx.prisma.levelmodTempBan.findMany({
		where: { guildId: message.guild.id, unbanAt: { gt: new Date() } },
	}).catch(() => []);
	let bans = [];
	try {
		const fetchedBans = await message.guild.bans.fetch();
		bans = [...fetchedBans.values()].slice(0, 15).map((ban) => ({ userId: ban.user.id }));
	} catch {
		bans = [];
	}
	const rows = cases.activePunishments({ mutes, bans, jailed, tempBans }, Date.now());
	if (!rows.length) return reply(message, "🐰 No active punishments on the list I can see.");
	const lines = ["## 🥕 Active punishments", ...rows.slice(0, 20).map((row) => `• **${row.kind}** <@${row.userId}>${row.until ? ` until <t:${Math.floor(Number(row.until) / 1000)}:R>` : ""}`)];
	return reply(message, lines.join("\n"));
}

async function caseproof(message, args, ctx) {
	const num = Number(args[0]);
	if (!Number.isInteger(num) || num < 1) return reply(message, "🐰 Use `caseproof <number>` and attach a picture.", ERROR);
	const existing = await ctx.prisma.moderationCase.findUnique({
		where: { guildId_caseNumber: { guildId: message.guild.id, caseNumber: num } },
	});
	if (!existing) return reply(message, `🥕 No case #${num}.`, ERROR);
	const att = message.attachments?.first?.() || [...(message.attachments?.values?.() || [])][0];
	const proof = cases.proofFromAttachment(att);
	if (proof.error) return reply(message, `🐰 ${proof.error}`, ERROR);
	await ctx.prisma.levelmodCaseExtra.upsert({
		where: { guildId_caseNumber: { guildId: message.guild.id, caseNumber: num } },
		create: { guildId: message.guild.id, caseNumber: num, proofUrl: proof.url },
		update: { proofUrl: proof.url, deleted: false },
	});
	return reply(message, `🥕 Proof tucked onto case #${num}.`);
}

async function purgefilter(message, args, ctx) {
	let prefix = "c.";
	try {
		const guild = await message.client.db.guild.get(message.guild.id);
		if (guild?.prefix) prefix = guild.prefix;
	} catch { /* default prefix */ }
	const parsed = purge.parsePurgeArgs(args, [prefix, "c."]);
	if (parsed.error) return reply(message, `🐰 ${parsed.error}`, ERROR);
	const channel = message.mentions?.channels?.first?.() || message.channel;
	if (!channel?.messages?.fetch || !channel.bulkDelete) return reply(message, "🥕 I can only sweep a text channel.", ERROR);
	let before;
	let deleted = 0;
	let skippedOld = 0;
	const want = parsed.spec.count;
	for (let scan = 0; scan < 8 && deleted < want; scan++) {
		const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
		if (!batch.size) break;
		const oldest = typeof batch.last === "function" ? batch.last() : [...batch.values()].at(-1);
		before = oldest?.id;
		const victims = [];
		for (const msg of batch.values()) {
			if (msg.id === message.id) continue;
			const age = Date.now() - (msg.createdTimestamp || 0);
			if (age > 14 * 24 * 60 * 60 * 1000) {
				skippedOld += 1;
				continue;
			}
			if (purge.matchPurge(purge.describeMessage(msg), parsed.spec)) victims.push(msg);
			if (deleted + victims.length >= want) break;
		}
		const slice = victims.slice(0, want - deleted);
		if (slice.length === 1) {
			const ok = await slice[0].delete().then(() => true).catch(() => false);
			if (ok) deleted += 1;
		} else if (slice.length > 1) {
			const res = await channel.bulkDelete(slice, true).catch(() => null);
			deleted += res?.size || 0;
		}
		if (batch.size < 100) break;
	}
	return reply(message, `🐰 Swept **${deleted}** ${parsed.spec.kind} message${deleted === 1 ? "" : "s"}.${skippedOld ? ` Skipped ${skippedOld} that were older than 14 days.` : ""}`);
}

async function bandefault(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	if (!args[0]) {
		return reply(message, `## 🥕 Default ban\n**Length:** ${settings.banDefaultSeconds ? moderation.formatDuration(settings.banDefaultSeconds) : "permanent"}\n**Delete days:** ${settings.banDeleteDays}\n\`bandefault 7d 1\` or \`bandefault off 0\``);
	}
	let seconds = settings.banDefaultSeconds;
	if (["off", "permanent", "perm"].includes(args[0].toLowerCase())) seconds = 0;
	else {
		const parsed = parseDuration(args[0]);
		if (!parsed) return reply(message, "🐰 Give a length like `1d` or `off`, then optional delete days (0–7).", ERROR);
		seconds = parsed;
	}
	let deleteDays = settings.banDeleteDays;
	if (args[1] != null) deleteDays = defaults.clampDeleteDays(args[1]);
	await ctx.prisma.levelmodGuild.update({
		where: { guildId: message.guild.id },
		data: { banDefaultSeconds: seconds, banDeleteDays: deleteDays },
	});
	return reply(message, `🥕 Default ban is **${seconds ? moderation.formatDuration(seconds) : "permanent"}**, deleting **${deleteDays}** day(s) of messages. \`forceban\` uses this.`);
}

async function mutedefault(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	if (!args[0]) return reply(message, `## 🐰 Default mute\n**Now:** ${moderation.formatDuration(settings.muteDefaultSeconds)}\n\`mutedefault 10m\`\n\`hopmute @bunny\` uses it when you don't pass a length.`);
	const seconds = parseDuration(args[0]);
	if (!seconds) return reply(message, "🥕 Give a length like `10m` or `1h`.", ERROR);
	const safe = defaults.resolveMuteSeconds(settings, seconds);
	await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { muteDefaultSeconds: safe } });
	return reply(message, `🐰 Default mute is **${moderation.formatDuration(safe)}**.`);
}

async function hopmute(message, args, ctx) {
	const member = memberFrom(message);
	if (!member) return reply(message, "🥕 Mention a bunny to mute. `hopmute @bunny` or `hopmute @bunny 30m`.", ERROR);
	const settings = await ensure(ctx.prisma, message.guild.id);
	const durText = args.find((arg) => parseDuration(arg));
	const seconds = defaults.resolveMuteSeconds(settings, durText ? parseDuration(durText) : null);
	const reason = args.filter((arg) => !arg.startsWith("<@") && arg !== durText).join(" ") || "No reason provided";
	try {
		await member.timeout(seconds * 1000, `${message.author.tag}: ${reason}`);
	} catch (err) {
		return reply(message, `🐰 I couldn't mute them. ${err.message}`, ERROR);
	}
	const modCase = await moderation.createCase({
		prisma: ctx.prisma, guildId: message.guild.id, moderatorId: message.author.id, targetId: member.id, type: "timeout", reason, duration: seconds,
	});
	await logCase(message, modCase, "timeout", member.id, reason, seconds);
	return reply(message, `🥕 <@${member.id}> is muted for **${moderation.formatDuration(seconds)}**. Case #${modCase.caseNumber}.`);
}

async function modlogstyle(message, args, ctx) {
	const settings = await ensure(ctx.prisma, message.guild.id);
	if (!args[0]) {
		const ch = settings.modLogChannelId ? `<#${settings.modLogChannelId}>` : "not set";
		return reply(message, `## 🐰 Mod log\n**Style:** ${settings.modLogStyle}\n**Channel:** ${ch}\n\`modlogstyle embed\` · \`modlogstyle plain\` · \`modlogstyle channel #logs\` · \`modlogstyle channel off\``);
	}
	const head = args[0].toLowerCase();
	if (head === "embed" || head === "plain") {
		await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { modLogStyle: head } });
		return reply(message, `🥕 Mod log style is **${head}**.`);
	}
	if (head === "channel") {
		if (["off", "clear"].includes((args[1] || "").toLowerCase())) {
			await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { modLogChannelId: null } });
			return reply(message, "🐰 Mod log channel cleared.");
		}
		const channel = message.mentions?.channels?.first?.();
		if (!channel) return reply(message, "🥕 Mention a channel.", ERROR);
		await ctx.prisma.levelmodGuild.update({ where: { guildId: message.guild.id }, data: { modLogChannelId: channel.id } });
		return reply(message, `🐰 Mod logs will hop into ${channel}.`);
	}
	return reply(message, "🐰 Use embed, plain, or channel.", ERROR);
}

async function togglensfw(message, args, ctx) {
	const channel = message.mentions?.channels?.first?.() || message.channel;
	if (typeof channel?.setNSFW !== "function" || channel.nsfw === undefined) {
		return reply(message, "🥕 That channel can't be age-restricted. Try a normal text or forum channel.", ERROR);
	}
	const next = !channel.nsfw;
	try {
		await channel.setNSFW(next, `levelmod togglensfw by ${message.author.tag}`);
	} catch (err) {
		return reply(message, `🐰 I couldn't change the age gate. ${err.message}`, ERROR);
	}
	return reply(message, next
		? `🥕 ${channel} is age-restricted now.`
		: `🐰 ${channel} is no longer age-restricted.`);
}

function hierarchyOk(guild, role) {
	const me = guild.members?.me;
	if (!me || !role) return false;
	return !role.managed && role.position < me.roles.highest.position;
}

async function giverole(message, args, ctx) {
	const member = memberFrom(message);
	const role = roleFrom(message);
	if (!member || !role) return reply(message, "🥕 Use `giverole @bunny @role`.", ERROR);
	if (!hierarchyOk(message.guild, role)) return reply(message, "🐰 That role is above my paws.", ERROR);
	await member.roles.add(role.id).catch((err) => { throw err; });
	return reply(message, `🥕 Gave ${role} to <@${member.id}>.`);
}

async function takerole(message, args, ctx) {
	const member = memberFrom(message);
	const role = roleFrom(message);
	if (!member || !role) return reply(message, "🥕 Use `takerole @bunny @role`.", ERROR);
	if (!hierarchyOk(message.guild, role)) return reply(message, "🐰 That role is above my paws.", ERROR);
	await member.roles.remove(role.id);
	return reply(message, `🐰 Took ${role} from <@${member.id}>.`);
}

async function rolemake(message, args, ctx) {
	const hoist = args.some((arg) => arg.toLowerCase() === "hoist");
	const mentionable = args.some((arg) => ["mention", "mentionable"].includes(arg.toLowerCase()));
	const color = args.map(roles.parseHex).find((n) => n !== null);
	const name = args.filter((arg) => {
		const lower = arg.toLowerCase();
		return roles.parseHex(arg) === null && !["hoist", "mention", "mentionable"].includes(lower);
	}).join(" ").trim();
	const exists = message.guild.roles.cache.find((role) => role.name.toLowerCase() === name.toLowerCase());
	const plan = roles.planRoleUpsert({ exists: Boolean(exists), name, color, hoist, mentionable });
	if (plan.error) return reply(message, `🐰 ${plan.error}`, ERROR);
	try {
		if (plan.action === "create") {
			await message.guild.roles.create({
				name: plan.name,
				color: plan.color,
				hoist: plan.hoist,
				mentionable: plan.mentionable,
				reason: `levelmod rolemake by ${message.author.tag}`,
			});
		} else {
			if (!hierarchyOk(message.guild, exists)) return reply(message, "🐰 That role is above my paws.", ERROR);
			await exists.edit({
				name: plan.name,
				color: plan.color,
				hoist: plan.hoist,
				mentionable: plan.mentionable,
				reason: `levelmod rolemake by ${message.author.tag}`,
			});
		}
	} catch (err) {
		return reply(message, `🥕 I couldn't save that role. ${err.message}`, ERROR);
	}
	return reply(message, plan.action === "create"
		? `🐰 Made a role named **${plan.name}**.`
		: `🥕 Updated the role **${plan.name}**.`);
}

async function rolecolor(message, args, ctx) {
	const role = roleFrom(message);
	const hex = args.map(roles.parseHex).find((n) => n !== null);
	if (!role || hex == null) return reply(message, "🐰 Use `rolecolor @role #F4A7C3`.", ERROR);
	if (!hierarchyOk(message.guild, role)) return reply(message, "🥕 That role is above my paws.", ERROR);
	try {
		await role.setColor(hex);
	} catch (err) {
		return reply(message, `🐰 I couldn't dye that role. ${err.message}`, ERROR);
	}
	return reply(message, `🥕 ${role} is now ${roles.hexText(hex)}.`);
}

async function massrole(message, args, ctx) {
	const mode = (args[0] || "").toLowerCase();
	const role = roleFrom(message);
	if ((mode !== "add" && mode !== "remove") || !role) {
		return reply(message, "🐰 Use `massrole add @role` or `massrole remove @role`. I'll ask you to confirm before I touch the whole burrow.", ERROR);
	}
	if (!hierarchyOk(message.guild, role)) return reply(message, "🥕 That role is above my paws.", ERROR);
	const row = new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`levelmod:massrole:${mode}:${role.id}`)
			.setLabel(mode === "add" ? "Give it to the burrow" : "Take it from the burrow")
			.setStyle(mode === "add" ? ButtonStyle.Primary : ButtonStyle.Danger),
	);
	return message.reply(buildPanel(
		`## 🐰 Whole-burrow role\n${mode === "add" ? "Give" : "Remove"} ${role} for every bunny I can reach.\n-# Only you should press this. Bots are skipped.`,
		[row],
		{ color: PINK },
	));
}

async function nickset(message, args, ctx) {
	const member = memberFrom(message);
	if (!member) return reply(message, "🥕 Use `nickset @bunny New name` or `nickset @bunny clear`.", ERROR);
	const plan = roles.planNick(args.slice(1).join(" "));
	if (plan.error) return reply(message, `🐰 ${plan.error}`, ERROR);
	try {
		await member.setNickname(plan.nick, `levelmod nickset by ${message.author.tag}`);
	} catch (err) {
		return reply(message, `🥕 I couldn't change that nickname. ${err.message}`, ERROR);
	}
	return reply(message, plan.nick
		? `🐰 <@${member.id}> is now **${plan.nick}**.`
		: `🥕 Cleared the nickname for <@${member.id}>.`);
}

async function staffRoles(message, args, ctx, kind) {
	const label = kind === "dashboard" ? "dashboard manager" : "moderator";
	const sub = (args[0] || "list").toLowerCase();
	if (sub === "list") {
		const rows = await ctx.prisma.levelmodStaffRole.findMany({ where: { guildId: message.guild.id, kind } });
		if (!rows.length) return reply(message, `🐰 No ${label} roles yet. \`add @role\` or \`remove @role\`.`);
		return reply(message, `## 🥕 ${label} roles\n${rows.map((row) => `• <@&${row.roleId}>`).join("\n")}`);
	}
	const role = roleFrom(message);
	if (!role || (sub !== "add" && sub !== "remove")) return reply(message, `🐰 Use \`add @role\`, \`remove @role\`, or \`list\`.`, ERROR);
	if (sub === "add") {
		await ctx.prisma.levelmodStaffRole.upsert({
			where: { guildId_roleId_kind: { guildId: message.guild.id, roleId: role.id, kind } },
			create: { guildId: message.guild.id, roleId: role.id, kind },
			update: {},
		});
		return reply(message, kind === "dashboard"
			? `🥕 ${role} can edit settings without Manage Server. They don't get extra mod powers.`
			: `🐰 ${role} can use mod hops. Discord still decides what I myself am allowed to do.`);
	}
	await ctx.prisma.levelmodStaffRole.deleteMany({ where: { guildId: message.guild.id, roleId: role.id, kind } });
	return reply(message, `🥕 Removed ${role} from the ${label} list.`);
}

async function rrtype(message, args, ctx) {
	const mode = roles.normalizeReactionMode(args[0]);
	const link = builder.parseMessageLink(args[1] || args.find((arg) => String(arg).includes("discord.com/channels")) || "");
	if (!mode || !link) {
		return reply(message, "🐰 Use `rrtype toggle|group-lock|persistent|reverse <message link>`.\nToggle adds and removes. Group-lock keeps one role from that message. Persistent stays when the reaction leaves. Reverse takes the role when they react.");
	}
	if (link.guildId !== message.guild.id) return reply(message, "🥕 That message is in another burrow.", ERROR);
	await ctx.prisma.levelmodReactionMode.upsert({
		where: { messageId: link.messageId },
		create: { messageId: link.messageId, guildId: message.guild.id, mode },
		update: { mode },
	});
	return reply(message, `🥕 That reaction-role message now uses **${mode}**. It still needs a reaction role on the same message.`);
}

async function colorpalette(message, args, ctx) {
	const picked = roles.palette(args[0]);
	if (!picked) return reply(message, "🐰 Pick `normal` (20), `pastel` (8), or `dark` (8). I'll make any missing colour roles.", ERROR);
	let made = 0;
	let skipped = 0;
	try {
		for (const [name, color] of picked.colors) {
			if (message.guild.roles.cache.some((role) => role.name === name)) {
				skipped += 1;
				continue;
			}
			await message.guild.roles.create({ name, color, reason: `levelmod ${picked.name} palette by ${message.author.tag}` });
			made += 1;
		}
	} catch (err) {
		return reply(message, `🥕 I made ${made} roles, then stopped. ${err.message}`, ERROR);
	}
	return reply(message, `🐰 **${picked.name}** palette: made **${made}** colour roles, skipped **${skipped}** that were already here.`);
}

function tailAfter(content, marker) {
	const source = String(content || "");
	const at = source.toLowerCase().indexOf(String(marker || "").toLowerCase());
	if (at < 0) return "";
	return source.slice(at + String(marker).length).trim();
}

async function sendSpec(channel, spec) {
	const buttons = (spec.buttons || []).slice(0, 5).map((button) =>
		new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(button.label).setURL(button.url),
	);
	const rows = buttons.length ? [new ActionRowBuilder().addComponents(...buttons)] : [];
	if (spec.display === "v2") {
		const text = [spec.title && `## ${spec.title}`, spec.description || spec.content].filter(Boolean).join("\n");
		const payload = rows.length ? buildPanel(text, rows, { color: spec.color }) : buildMessage(text, spec.color);
		return channel.send(payload);
	}
	const embed = new EmbedBuilder().setColor(spec.color || PINK);
	if (spec.title) embed.setTitle(spec.title);
	if (spec.description) embed.setDescription(spec.description);
	for (const field of spec.fields || []) embed.addFields({ name: field.name, value: field.value });
	return channel.send({
		content: spec.content || undefined,
		embeds: [embed],
		components: rows,
		allowedMentions: { parse: [] },
	});
}

async function msgbuild(message, args, ctx) {
	const sub = (args[0] || "help").toLowerCase();
	if (sub === "list") {
		const rows = await ctx.prisma.levelmodSavedMessage.findMany({
			where: { guildId: message.guild.id },
			orderBy: { name: "asc" },
			take: 25,
		});
		if (!rows.length) return reply(message, "🐰 No saved messages yet.");
		return reply(message, `## 🥕 Saved messages\n${rows.map((row) => `• \`${row.name}\``).join("\n")}`);
	}
	if (sub === "save") {
		const named = builder.savedName(args[1]);
		if (named.error) return reply(message, `🐰 ${named.error}`, ERROR);
		const raw = tailAfter(message.content, args[1]).replace(/;\s*/g, "\n");
		const parsed = builder.parseBuilderSpec(raw);
		if (parsed.error) return reply(message, `🥕 ${parsed.error}`, ERROR);
		await ctx.prisma.levelmodSavedMessage.upsert({
			where: { guildId_name: { guildId: message.guild.id, name: named.name } },
			create: { guildId: message.guild.id, name: named.name, authorId: message.author.id, payload: parsed.spec },
			update: { payload: parsed.spec, authorId: message.author.id },
		});
		return reply(message, `🐰 Saved **${named.name}**. Send it with \`msgbuild send ${named.name}\`. Lines can be separated with semicolons.\n\`title:\` \`description:\` \`content:\` \`color:\` \`display: v2\` \`button: Label|https://\` \`field: Name|value\``);
	}
	if (sub === "send" || sub === "resend") {
		const named = builder.savedName(args[1]);
		if (named.error) return reply(message, `🐰 ${named.error}`, ERROR);
		const row = await ctx.prisma.levelmodSavedMessage.findUnique({
			where: { guildId_name: { guildId: message.guild.id, name: named.name } },
		});
		if (!row) return reply(message, copy.missing, ERROR);
		const channel = message.mentions?.channels?.first?.() || message.channel;
		let sent;
		try {
			sent = await sendSpec(channel, row.payload);
		} catch (err) {
			return reply(message, `🥕 I couldn't send that. ${err.message}`, ERROR);
		}
		await ctx.prisma.levelmodSavedMessage.update({
			where: { id: row.id },
			data: { channelId: channel.id, messageId: sent.id },
		}).catch(() => {});
		return reply(message, `🐰 Sent **${named.name}**.`);
	}
	return reply(message, "## 🐰 Message builder\n`msgbuild save welcome title: Hi; description: Grab a carrot; display: v2; button: Hop|https://example.com`\n`msgbuild send welcome` · `msgbuild resend welcome` · `msgbuild list`");
}

async function msgedit(message, args, ctx) {
	const link = builder.parseMessageLink(args[0]);
	const plan = builder.planEdit({
		authorId: null,
		botId: message.client.user.id,
		embedCount: 0,
	}, args.slice(1).join(" "));
	if (!link) return reply(message, "🥕 Paste a message link, then the new words. I can only rewrite messages I sent.", ERROR);
	if (link.guildId !== message.guild.id) return reply(message, "🐰 That message is in another burrow.", ERROR);
	const channel = await message.client.channels.fetch(link.channelId).catch(() => null);
	const target = await channel?.messages?.fetch(link.messageId).catch(() => null);
	if (!target) return reply(message, "🥕 I couldn't find that message.", ERROR);
	const edit = builder.planEdit({
		authorId: target.author?.id,
		botId: message.client.user.id,
		embedCount: target.embeds?.length || 0,
	}, args.slice(1).join(" "));
	if (edit.error) return reply(message, `🐰 ${edit.error}`, ERROR);
	try {
		if (edit.embed) {
			const embed = EmbedBuilder.from(target.embeds[0]).setDescription(edit.description);
			await target.edit({ embeds: [embed] });
		} else {
			await target.edit({ content: edit.content });
		}
	} catch (err) {
		return reply(message, `🥕 I couldn't rewrite it. ${err.message}`, ERROR);
	}
	void plan;
	return reply(message, "🐰 Rewrote that message.");
}

async function bunnysay(message, args) {
	const parsed = builder.parseSayArgs(args);
	if (parsed.error) return reply(message, `🐰 ${parsed.error}`, ERROR);
	const spoken = sprinkle(parsed.text);
	try {
		let sent;
		if (parsed.embed) {
			const embed = new EmbedBuilder().setColor(PINK).setDescription(spoken).setFooter({ text: "🥕 a little hop from cassie" });
			sent = await message.channel.send({ embeds: [embed] });
		} else {
			sent = await message.channel.send({ content: spoken, allowedMentions: { parse: ["users"] } });
		}
		if (parsed.vote) {
			await sent.react("👍").catch(() => {});
			await sent.react("👎").catch(() => {});
		}
		await message.delete().catch(() => {});
	} catch (err) {
		return reply(message, `🥕 I couldn't say that. ${err.message}`, ERROR);
	}
	return null;
}

const handlers = {
	reactionxp, curve: curveCmd, maxlevel, xpsource, wordxp, effort, voteboost, voicescale, xptoggle,
	weekboard, monthboard, highlight, reactboard, vanity, firstplace, leavereset,
	setlevel, setprogress, resetxp, xplock, lvltags, lvlimage, lvltest, lvlembed, voiceboard, boostmode,
	forceban, unwarn, clearwarns, caseedit, mutelist, punishlist, caseproof, purgefilter,
	bandefault, mutedefault, hopmute, modlogstyle, togglensfw,
	giverole, takerole, rolemake, rolecolor, massrole, nickset,
	modroles: (message, args, ctx) => staffRoles(message, args, ctx, "moderator"),
	dashroles: (message, args, ctx) => staffRoles(message, args, ctx, "dashboard"),
	rrtype, colorpalette, msgbuild, msgedit, bunnysay,
};

const kinds = {
	weekboard: "public", monthboard: "public", reactboard: "public", voiceboard: "public", lvltest: "public",
	forceban: "mod", unwarn: "mod", clearwarns: "mod", caseedit: "mod", mutelist: "mod", punishlist: "mod",
	caseproof: "mod", purgefilter: "mod", hopmute: "mod", togglensfw: "mod", giverole: "mod", takerole: "mod",
	rolemake: "mod", rolecolor: "mod", massrole: "mod", nickset: "mod", rrtype: "mod", colorpalette: "mod",
	msgbuild: "messages", msgedit: "messages", bunnysay: "messages",
};

async function run(name, message, args) {
	const handler = handlers[name];
	if (!handler) return reply(message, "🐰 That hop isn't in this burrow.", ERROR);
	const kind = kinds[name] || "settings";
	try {
		const ctx = name === "bunnysay" ? await open(message, kind) : await open(message, kind);
		if (!ctx) return;
		return await handler(message, args || [], ctx);
	} catch (err) {
		return reply(message, `🐰 Something went wrong with that hop. ${err.message || "Unknown error"}`, ERROR);
	}
}

module.exports = { run, handlers, previewPayload };
