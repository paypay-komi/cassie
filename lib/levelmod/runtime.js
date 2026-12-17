// Live XP hops. Pure rules live next to this file; this one talks to Prisma
// and Discord. If the levelmod tables are missing, every function returns
// { handled: false } so Cassie's original leveling keeps going.

const { ChannelType } = require("discord.js");
const levels = require("../levels");
const award = require("./award");
const periods = require("./periods");
const { planReaction, firstPlaceDiff } = require("./roles");
const { levelFromTotal } = require("./curve");

async function loadSettings(prisma, guildId) {
	if (!prisma?.levelmodGuild?.findUnique) return null;
	return prisma.levelmodGuild.findUnique({ where: { guildId } }).catch(() => null);
}

function classifyMessage(message) {
	const channel = message.channel;
	const thread = typeof channel?.isThread === "function" ? channel.isThread() : false;
	const parentType = channel?.parent?.type;
	const forum = Boolean(thread && (parentType === ChannelType.GuildForum || parentType === ChannelType.GuildMedia));
	const textInVoice = channel?.type === ChannelType.GuildVoice
		|| channel?.type === ChannelType.GuildStageVoice
		|| parentType === ChannelType.GuildVoice
		|| parentType === ChannelType.GuildStageVoice;
	const slash = Boolean(message.interaction || message.interactionMetadata);
	return { thread: thread && !forum, forum, textInVoice, slash };
}

function countImages(message) {
	const attachments = message.attachments ? [...message.attachments.values()] : [];
	let images = attachments.filter((att) =>
		String(att.contentType || "").startsWith("image/")
		|| /\.(png|jpe?g|gif|webp)$/i.test(att.name || ""),
	).length;
	for (const embed of message.embeds || []) {
		if (embed?.image || embed?.thumbnail) images += 1;
	}
	return images;
}

async function collectMultipliers(prisma, guildId, member, channelId, base) {
	const values = [];
	const baseNum = Number(base);
	if (Number.isFinite(baseNum) && baseNum > 0) values.push(baseNum);
	try {
		const rows = await prisma.levelMultiplier.findMany({ where: { guildId } });
		for (const row of rows) {
			if (row.targetType === "role" && member?.roles?.cache?.has?.(row.targetId)) values.push(row.multiplier);
			else if (row.targetType === "channel" && row.targetId === channelId) values.push(row.multiplier);
		}
	} catch {
		/* multipliers are optional */
	}
	return values;
}

async function cooldownUntil(prisma, guildId, userId, source) {
	const row = await prisma.levelmodCooldown.findUnique({
		where: { guildId_userId_source: { guildId, userId, source } },
	}).catch(() => null);
	return row?.until ? new Date(row.until).getTime() : 0;
}

async function voteIsActive(prisma, guildId, userId, now, settings) {
	if (!settings?.voteBoostEnabled) return false;
	const row = await prisma.levelmodMember.findUnique({
		where: { guildId_userId: { guildId, userId } },
	}).catch(() => null);
	return award.voteActive(row?.voteBoostUntil, now);
}

async function totalXp(prisma, guildId, userId) {
	const row = await prisma.memberXP.findUnique({
		where: { guildId_userId: { guildId, userId } },
	}).catch(() => null);
	return row ? Number(row.xp) : 0;
}

async function decideTextXp(client, message, member, config) {
	const prisma = client.db?.prisma;
	const settings = await loadSettings(prisma, message.guild.id);
	if (!settings) return { handled: false };
	const now = Date.now();
	const decision = award.decideTextAward(settings, {
		...classifyMessage(message),
		content: message.content || "",
		imageCount: countImages(message),
		lastUntil: await cooldownUntil(prisma, message.guild.id, member.id, "text"),
		now,
		multipliers: await collectMultipliers(prisma, message.guild.id, member, message.channelId, config?.textMultiplier),
		voteActive: await voteIsActive(prisma, message.guild.id, member.id, now, settings),
		totalXp: await totalXp(prisma, message.guild.id, member.id),
	});
	return { handled: true, settings, ...decision };
}

async function decideVoiceXp(client, member, channelId, seconds, config, state) {
	const prisma = client.db?.prisma;
	const settings = await loadSettings(prisma, member.guild.id);
	if (!settings) return { handled: false };
	const now = Date.now();
	const channel = state?.channel;
	let members = 1;
	if (channel?.members?.filter) {
		members = channel.members.filter((m) => !m.user?.bot).size;
	}
	const decision = award.decideVoiceAward(settings, {
		seconds,
		members,
		selfMuted: Boolean(state?.selfMute || state?.serverMute),
		selfDeaf: Boolean(state?.selfDeaf || state?.serverDeaf),
		now,
		multipliers: await collectMultipliers(prisma, member.guild.id, member, channelId, config?.voiceMultiplier),
		voteActive: await voteIsActive(prisma, member.guild.id, member.id, now, settings),
		totalXp: await totalXp(prisma, member.guild.id, member.id),
	});
	return { handled: true, settings, ...decision };
}

async function writeCooldown(prisma, guildId, userId, source, untilMs) {
	if (!untilMs || !source) return;
	const until = new Date(untilMs);
	await prisma.levelmodCooldown.upsert({
		where: { guildId_userId_source: { guildId, userId, source } },
		create: { guildId, userId, source, until },
		update: { until },
	}).catch(() => {});
}

async function syncFirstPlace(client, guild, settings) {
	if (!settings?.firstPlaceRoleId || !guild) return;
	const prisma = client.db.prisma;
	const top = await prisma.memberXP.findFirst({
		where: { guildId: guild.id, xp: { gt: 0 } },
		orderBy: { xp: "desc" },
	}).catch(() => null);
	const diff = firstPlaceDiff(settings.firstPlaceUserId, top?.userId || null);
	if (!diff.give && !diff.take) return;
	if (diff.take && diff.take !== diff.give) {
		const prev = await guild.members.fetch(diff.take).catch(() => null);
		if (prev) await prev.roles.remove(settings.firstPlaceRoleId).catch(() => {});
	}
	if (diff.give) {
		const next = await guild.members.fetch(diff.give).catch(() => null);
		if (next) await next.roles.add(settings.firstPlaceRoleId).catch(() => {});
	}
	await prisma.levelmodGuild.update({
		where: { guildId: guild.id },
		data: { firstPlaceUserId: diff.give },
	}).catch(() => {});
}

async function finalize(client, guild, userId, gain, settings, extra = {}) {
	const prisma = client.db.prisma;
	const guildId = guild.id;
	await writeCooldown(prisma, guildId, userId, extra.source, extra.cooldownUntil);
	const existing = await prisma.levelmodMember.findUnique({
		where: { guildId_userId: { guildId, userId } },
	}).catch(() => null);
	const bump = periods.bumpPeriod(existing || { userId }, gain, new Date());
	const data = { ...bump };
	if (extra.reaction === "given" || extra.reaction === "received") {
		const given = BigInt(existing?.reactionXpGiven || 0) + (extra.reaction === "given" ? BigInt(gain) : 0n);
		const received = BigInt(existing?.reactionXpReceived || 0) + (extra.reaction === "received" ? BigInt(gain) : 0n);
		data.reactionXpGiven = given;
		data.reactionXpReceived = received;
		data.reactionXpTotal = given + received;
	}
	await prisma.levelmodMember.upsert({
		where: { guildId_userId: { guildId, userId } },
		create: { guildId, userId, ...data },
		update: data,
	});
	const row = await prisma.memberXP.findUnique({
		where: { guildId_userId: { guildId, userId } },
	});
	if (!row) return null;
	const afterXp = Number(row.xp);
	const before = levelFromTotal(settings, Math.max(0, afterXp - gain));
	const after = levelFromTotal(settings, afterXp);
	if (row.level !== after.level) {
		await prisma.memberXP.update({
			where: { guildId_userId: { guildId, userId } },
			data: { level: after.level },
		}).catch(() => {});
	}
	await syncFirstPlace(client, guild, settings);
	return { leveledUp: after.level > before.level, level: after.level };
}

async function awardReaction(client, reaction, user) {
	if (!user || user.bot) return;
	const message = reaction.message;
	if (message?.partial) {
		try { await message.fetch(); } catch { return; }
	}
	if (!message?.guild) return;
	const prisma = client.db?.prisma;
	const settings = await loadSettings(prisma, message.guild.id);
	if (!settings?.reactionXpEnabled) return;
	let config;
	try { config = await levels.getConfig(prisma, message.guild.id); } catch { return; }
	if (!config.enabled) return;

	const grant = async (userId, side) => {
		const member = await message.guild.members.fetch(userId).catch(() => null);
		if (!member || member.user?.bot) return;
		try {
			if (await levels.isIgnored(prisma, message.guild.id, member, message.channelId)) return;
		} catch { /* still award */ }
		const now = Date.now();
		const decision = award.decideReactionAward(settings, {
			side,
			lastUntil: await cooldownUntil(prisma, message.guild.id, userId, `react-${side}`),
			now,
			multipliers: await collectMultipliers(prisma, message.guild.id, member, message.channelId, config.textMultiplier),
			voteActive: await voteIsActive(prisma, message.guild.id, userId, now, settings),
			totalXp: await totalXp(prisma, message.guild.id, userId),
		});
		if (decision.skip) return;
		const res = await levels.addXp(prisma, message.guild.id, userId, decision.gain).catch(() => null);
		if (!res) return;
		const fin = await finalize(client, message.guild, userId, decision.gain, settings, {
			source: `react-${side}`,
			cooldownUntil: decision.cooldownUntil,
			reaction: side,
		}).catch(() => null);
		if (fin?.leveledUp) {
			await levels.handleLevelUp(client, message.guild, member, config, fin.level);
		}
	};

	await grant(user.id, "given");
	const authorId = message.author?.id;
	if (authorId && authorId !== user.id && !message.author.bot) {
		await grant(authorId, "received");
	}
}

async function applyReactionMode({ guild, member, tracked, entry, mode, action }) {
	const siblings = (tracked.entries || [])
		.map((row) => row.roleId)
		.filter((roleId) => roleId && roleId !== entry.roleId);
	const plan = planReaction({
		mode,
		action,
		hasRole: member.roles.cache.has(entry.roleId),
		siblingRoleIds: siblings,
	});
	if (!plan) return;
	for (const id of plan.remove) {
		const roleId = id === "self" ? entry.roleId : id;
		await member.roles.remove(roleId).catch(() => {});
	}
	for (const id of plan.add) {
		const roleId = id === "self" ? entry.roleId : id;
		await member.roles.add(roleId).catch(() => {});
	}
	void guild;
}

async function onLeave(client, member) {
	if (!member?.guild || member.user?.bot) return;
	const prisma = client.db?.prisma;
	const settings = await loadSettings(prisma, member.guild.id);
	if (!settings?.resetOnLeave) return;
	await prisma.memberXP.updateMany({
		where: { guildId: member.guild.id, userId: member.id },
		data: { xp: 0n, level: 0 },
	}).catch(() => {});
	if (settings.firstPlaceUserId === member.id) {
		await syncFirstPlace(client, member.guild, { ...settings, firstPlaceUserId: member.id });
	}
}

async function onVote(client, { userId } = {}) {
	if (!userId) return;
	const prisma = client.db?.prisma;
	if (!prisma?.levelmodGuild) return;
	const rows = await prisma.levelmodGuild.findMany({ where: { voteBoostEnabled: true } }).catch(() => []);
	const untilFor = (minutes) => award.boostUntil(Date.now(), minutes);
	for (const settings of rows) {
		const guild = client.guilds?.cache?.get(settings.guildId);
		if (!guild) continue;
		const member = await guild.members.fetch(userId).catch(() => null);
		if (!member) continue;
		const voteBoostUntil = untilFor(settings.voteBoostMinutes);
		await prisma.levelmodMember.upsert({
			where: { guildId_userId: { guildId: guild.id, userId } },
			create: { guildId: guild.id, userId, voteBoostUntil },
			update: { voteBoostUntil },
		}).catch(() => {});
	}
}

async function postHighlight(client, guild, settings, which, periodKey) {
	if (!settings.highlightChannelId) return false;
	const channel = guild.channels?.cache?.get(settings.highlightChannelId);
	if (!channel?.isTextBased?.()) return false;
	const members = await client.db.prisma.levelmodMember.findMany({
		where: { guildId: guild.id },
	}).catch(() => []);
	const rows = periods.rankPeriod(members, periodKey, which, 10);
	const text = periods.formatHighlight(which, periodKey, rows);
	await channel.send({ content: text.slice(0, 2000), allowedMentions: { parse: [] } }).catch(() => {});
	return true;
}

async function tick(client) {
	const prisma = client.db?.prisma;
	if (!prisma?.levelmodGuild || !client.guilds?.cache) return;
	const now = new Date();
	const dueBans = await prisma.levelmodTempBan.findMany({
		where: { unbanAt: { lte: now } },
		take: 25,
	}).catch(() => []);
	for (const ban of dueBans) {
		const guild = client.guilds.cache.get(ban.guildId);
		if (!guild) continue;
		await guild.members.unban(ban.userId, "The timed ban hopped to an end.").catch(() => {});
		await prisma.levelmodTempBan.delete({ where: { id: ban.id } }).catch(() => {});
	}

	const guilds = await prisma.levelmodGuild.findMany({
		where: { OR: [{ highlightWeekly: true }, { highlightMonthly: true }] },
	}).catch(() => []);
	const prevWeek = periods.previousWeekKey(now);
	const prevMonth = periods.previousMonthKey(now);
	for (const settings of guilds) {
		const guild = client.guilds.cache.get(settings.guildId);
		if (!guild) continue;
		if (periods.highlightDue(settings.highlightWeeklyKey, prevWeek, settings.highlightWeekly)) {
			const posted = await postHighlight(client, guild, settings, "weekly", prevWeek);
			if (posted) {
				await prisma.levelmodGuild.update({
					where: { guildId: guild.id },
					data: { highlightWeeklyKey: prevWeek },
				}).catch(() => {});
			}
		}
		if (periods.highlightDue(settings.highlightMonthlyKey, prevMonth, settings.highlightMonthly)) {
			const posted = await postHighlight(client, guild, settings, "monthly", prevMonth);
			if (posted) {
				await prisma.levelmodGuild.update({
					where: { guildId: guild.id },
					data: { highlightMonthlyKey: prevMonth },
				}).catch(() => {});
			}
		}
	}
}

async function applyMassRole(guild, roleId, mode) {
	const { planMassRole } = require("./roles");
	const fetched = await guild.members.fetch();
	const planned = planMassRole(
		[...fetched.values()].map((member) => ({
			id: member.id,
			bot: member.user?.bot,
			manageable: member.manageable !== false,
			roleIds: [...member.roles.cache.keys()],
		})),
		roleId,
		mode,
	);
	let done = 0;
	let failed = 0;
	for (const id of planned) {
		const member = fetched.get(id);
		if (!member) continue;
		try {
			if (mode === "add") await member.roles.add(roleId);
			else await member.roles.remove(roleId);
			done += 1;
		} catch {
			failed += 1;
		}
	}
	return { done, failed, planned: planned.length };
}

module.exports = {
	loadSettings,
	classifyMessage,
	countImages,
	decideTextXp,
	decideVoiceXp,
	finalize,
	awardReaction,
	applyReactionMode,
	onLeave,
	onVote,
	tick,
	syncFirstPlace,
	applyMassRole,
};
