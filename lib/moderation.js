const { userMention, channelMention } = require("discord.js");
const { getLogger } = require("./logger");
const { parseDuration: parseDurationValue } = require("./duration");

const log = getLogger("Moderation");

async function nextCaseNumber(prisma, guildId) {
	const agg = await prisma.moderationCase.aggregate({
		where: { guildId },
		_max: { caseNumber: true },
	});
	return (agg._max.caseNumber ?? 0) + 1;
}

async function createCase({
	prisma,
	guildId,
	moderatorId,
	targetId,
	type,
	reason = "No reason provided",
	duration = null,
}) {
	const caseNumber = await nextCaseNumber(prisma, guildId);
	return prisma.moderationCase.create({
		data: { guildId, caseNumber, moderatorId, targetId, type, reason, duration },
	});
}

function formatDuration(seconds) {
	if (!seconds) return "N/A";
	const units = [
		["year", 31536000],
		["month", 2592000],
		["week", 604800],
		["day", 86400],
		["hour", 3600],
		["minute", 60],
		["second", 1],
	];
	const parts = [];
	let s = seconds;
	for (const [name, size] of units) {
		const v = Math.floor(s / size);
		if (v > 0) {
			parts.push(`${v} ${name}${v > 1 ? "s" : ""}`);
			s -= v * size;
		}
	}
	return parts.slice(0, 3).join(", ") || "0s";
}

function parseDuration(text) {
	return parseDurationValue(text);
}

function renderTemplate(template, vars) {
	return template
		.replaceAll("{user.tag}", vars.userTag ?? vars.user ?? "")
		.replaceAll("{user}", vars.user ?? "")
		.replaceAll("{moderator}", vars.moderator ?? "Unknown")
		.replaceAll("{guild}", vars.guild ?? "")
		.replaceAll("{reason}", vars.reason ?? "No reason provided")
		.replaceAll("{duration}", vars.duration ?? "N/A")
		.replaceAll("{case}", vars.caseNumber ? `#${vars.caseNumber}` : "#?")
		.replaceAll("{channel}", vars.channel ?? "");
}

// Resolve the shared mod log channel, preferring the config for this action.
async function findModLogChannelId(prisma, guildId, type) {
	const preferred = /^i(un)?mute$/.test(type) ? "imuteConfig" : /^r(un)?mute$/.test(type) ? "rmuteConfig" : "jailConfig";
	const models = [preferred, ...["jailConfig", "imuteConfig", "rmuteConfig"].filter((m) => m !== preferred)];
	for (const model of models) {
		if (!prisma?.[model]?.findUnique) continue;
		const cfg = await prisma[model].findUnique({ where: { guildId } }).catch(() => null);
		if (cfg?.logChannelId) return cfg.logChannelId;
	}
	return null;
}

/** Post a moderation case to the guild's mod log channel. Never throws. */
async function sendModLog(client, guild, { type, moderatorId, targetId, reason, duration, caseNumber }) {
	try {
		const channelId = await findModLogChannelId(client?.db?.prisma, guild.id, type);
		if (!channelId) return false;
		const channel = guild.channels?.cache?.get(channelId);
		if (!channel?.isTextBased?.()) return false;
		const { buildMessage } = require("./v2Reply");
		const lines = [
			`### ${caseTypeLabel(type)}${caseNumber ? ` · Case #${caseNumber}` : ""}`,
			`**Member:** ${userMention(targetId)} (${targetId})`,
			`**Moderator:** ${moderatorId ? userMention(moderatorId) : "Unknown"}`,
		];
		if (duration) lines.push(`**Duration:** ${formatDuration(duration)}`);
		lines.push(`**Reason:** ${String(reason || "No reason provided").slice(0, 1500)}`);
		await channel.send(buildMessage(lines.join("\n"), 0x5865f2));
		return true;
	} catch (err) {
		log.warn(`mod log skipped: ${err.message}`);
		return false;
	}
}

function logModCase(client, guild, modCase) {
	if (!modCase) return Promise.resolve(false);
	return sendModLog(client, guild, modCase);
}

/**
 * Send configured invoke messages (DM and/or mod channel) for a moderation action.
 */
async function sendInvoke(client, guild, { command, moderator, targetUser, reason, duration, caseNumber, channel }) {
	const prisma = client.db.prisma;
	const configs = await prisma.invokeConfig
		.findMany({ where: { guildId: guild.id, command } })
		.catch(() => []);

	const vars = {
		user: `${userMention(targetUser.id)}`,
		userTag: targetUser.tag,
		moderator: moderator ? `${userMention(moderator.id)}` : "Unknown",
		guild: guild.name,
		reason: reason || "No reason provided",
		duration: formatDuration(duration),
		caseNumber,
		channel: channel ? `${channelMention(channel.id)}` : "",
	};

	for (const cfg of configs) {
		const content = renderTemplate(cfg.content, vars);

		if (cfg.type === "dm") {
			try {
				await targetUser.send({ content, allowedMentions: { parse: [] } });
				await prisma.moderationLog
					.create({
						data: {
							guildId: guild.id,
							caseId: caseNumber ? String(caseNumber) : "",
							type: "dm_sent",
							content,
						},
					})
					.catch(() => {});
			} catch (err) {
				await prisma.moderationLog
					.create({
						data: {
							guildId: guild.id,
							caseId: caseNumber ? String(caseNumber) : "",
							type: "dm_failed",
							content: err.message,
						},
					})
					.catch(() => {});
			}
		} else if (cfg.type === "message") {
			if (channel && channel.isTextBased()) {
				await channel.send({ content, allowedMentions: { parse: [] } }).catch(() => {});
			}
		}
	}

	// jailMember already logs jail cases itself.
	if (command !== "jail") {
		await sendModLog(client, guild, {
			type: command,
			moderatorId: moderator?.id,
			targetId: targetUser.id,
			reason,
			duration,
			caseNumber,
		});
	}

	// Optional levelmod log channel. No-op until a guild sets one.
	try {
		const { maybeSend } = require("./levelmod/modlog");
		await maybeSend(client, guild, {
			caseNumber,
			type: command,
			target: vars.user,
			reason,
			duration: vars.duration,
		});
	} catch (err) {
		log.warn(`levelmod mod log skipped: ${err.message}`);
	}
}

async function applyRole(guild, member, roleId, label) {
	if (!roleId) return null;
	const role = guild.roles.cache.get(roleId);
	if (!role) return null;
	const me = guild.members.me;
	if (role.managed || (me && role.position >= me.roles.highest.position)) return null;
	try {
		await member.roles.add(roleId, label);
		return role;
	} catch (err) {
		log.warn(`${label} role add failed: ${err.message}`);
		return null;
	}
}

async function removeRole(guild, member, roleId, label) {
	if (!roleId) return;
	try {
		await member.roles.remove(roleId, label);
	} catch (err) {
		log.warn(`${label} role remove failed: ${err.message}`);
	}
}

async function warnCount(prisma, guildId, userId) {
	return prisma.moderationCase.count({
		where: { guildId, targetId: userId, type: "warn" },
	});
}

async function verbalWarnCount(prisma, guildId, userId) {
	return prisma.moderationCase.count({
		where: { guildId, targetId: userId, type: "verbal_warn" },
	});
}

function caseTypeLabel(type) {
	return type === "verbal_warn" ? "verbal warning" : String(type);
}

/** Apply the first matching warn-punishment threshold. */
async function escalateWarn(client, guild, member, reason) {
	const prisma = client.db.prisma;
	const count = await warnCount(prisma, guild.id, member.id).catch(() => 0);
	if (!count) return null;

	const thresholds = await prisma.warnPunishment
		.findMany({ where: { guildId: guild.id } })
		.catch(() => []);
	const applicable = thresholds
		.filter((t) => t.threshold <= count)
		.sort((a, b) => b.threshold - a.threshold);
	if (!applicable.length) return null;

	const punish = applicable[0];
	const base = { prisma, guildId: guild.id, moderatorId: client.user.id, targetId: member.id, reason: `Auto ${punish.action} after ${count} warns ${reason ? `· ${reason}` : ""}` };

	let escalationCase = null;
	switch (punish.action) {
		case "timeout":
			if (punish.duration) await member.timeout(punish.duration * 1000, `Escalation (${count} warns)`).catch(() => {});
			escalationCase = await createCase({ ...base, type: "timeout", duration: punish.duration });
			break;
		case "kick":
			await member.kick(`Escalation (${count} warns)`).catch(() => {});
			escalationCase = await createCase({ ...base, type: "kick" });
			break;
		case "jail":
			await jailMember(client, guild, member, {
				reason: base.reason,
				moderatorId: client.user?.id,
				source: "escalation",
			}).catch((err) => log.warn(`Escalation jail failed: ${err.message}`));
			break;
		case "softban":
			await member.ban({ deleteMessageSeconds: 60 * 60 * 24 * 7, reason: `Softban escalation (${count} warns)` }).catch(() => {});
			await guild.members.unban(member.id, "Softban complete").catch(() => {});
			escalationCase = await createCase({ ...base, type: "softban" });
			break;
		case "hardban":
			await member.ban({ deleteMessageSeconds: 60 * 60 * 24 * 7, reason: `Hardban escalation (${count} warns)` }).catch(() => {});
			escalationCase = await createCase({ ...base, type: "hardban" });
			break;
		case "ban":
			await member.ban({ reason: `Ban escalation (${count} warns)` }).catch(() => {});
			escalationCase = await createCase({ ...base, type: "ban" });
			break;
	}
	await logModCase(client, guild, escalationCase);
	return punish;
}

// ---- Jail (with role snapshot + restore) ----

// Roles we may strip and later restore: not @everyone, not integration-managed,
// and strictly below the bot's highest role so we never touch roles we cannot.
function collectRestorableRoleIds(guild, member) {
	const me = guild.members.me;
	if (!me) return [];
	return member.roles.cache
		.filter(
			(role) =>
				role.id !== guild.id &&
				!role.managed &&
				role.position < me.roles.highest.position,
		)
		.map((role) => role.id);
}

async function snapshotRoles(prisma, guild, member, source, moderatorId) {
	const roleIds = collectRestorableRoleIds(guild, member);
	await prisma.jailRoleSnapshot
		.upsert({
			where: { guildId_userId: { guildId: guild.id, userId: member.id } },
			create: {
				guildId: guild.id,
				userId: member.id,
				roleIds,
				source: source || "manual",
				moderatorId: moderatorId || null,
			},
			update: { roleIds, source: source || "manual", moderatorId: moderatorId || null },
		})
		.catch(() => {});
	return roleIds;
}

// Jail a member: snapshot their roles, strip them, add the jail role and move
// them to the jail voice channel if configured. Existing roles are preserved in
// the snapshot so `unjailMember` can restore them.
async function jailMember(client, guild, member, { reason, moderatorId, source = "manual" } = {}) {
	const prisma = client.db.prisma;
	const cfg = await prisma.jailConfig
		.findUnique({ where: { guildId: guild.id } })
		.catch(() => null);
	if (!cfg?.roleId) throw new Error("No jail role configured.");
	const role = guild.roles.cache.get(cfg.roleId);
	if (!role) throw new Error("The configured jail role no longer exists.");
	const me = guild.members.me;
	if (role.managed || (me && role.position >= me.roles.highest.position)) {
		throw new Error("The jail role is above me or managed by an integration.");
	}

	const stored = await snapshotRoles(prisma, guild, member, source, moderatorId);
	const stripped = stored.filter((id) => member.roles.cache.has(id));
	if (stripped.length) {
		await member.roles
			.remove(stripped, "Jailed (roles stored for restore)")
			.catch((err) => log.warn(`Jail role strip failed: ${err.message}`));
	}
	await member.roles.add(cfg.roleId, "Jailed").catch((err) => {
		log.warn(`Jail role add failed: ${err.message}`);
	});
	if (cfg.channelId && member.voice?.channelId) {
		await member.voice.setChannel(cfg.channelId).catch(() => {});
	}

	const modCase = await createCase({
		prisma,
		guildId: guild.id,
		moderatorId: moderatorId || client.user?.id,
		targetId: member.id,
		type: "jail",
		reason: reason || "No reason provided",
	});
	await logModCase(client, guild, modCase);
	return { role, case: modCase, stripped };
}

// Release a member from jail: remove the jail role and restore any snapshot.
async function unjailMember(client, guild, member, { reason, moderatorId } = {}) {
	const prisma = client.db.prisma;
	const cfg = await prisma.jailConfig
		.findUnique({ where: { guildId: guild.id } })
		.catch(() => null);

	let hadJailRole = false;
	if (cfg?.roleId) {
		hadJailRole = member.roles.cache.has(cfg.roleId);
		await removeRole(guild, member, cfg.roleId, "Unjailed");
	}

	const snapshot = await prisma.jailRoleSnapshot
		.findUnique({
			where: { guildId_userId: { guildId: guild.id, userId: member.id } },
		})
		.catch(() => null);

	let restored = [];
	if (snapshot?.roleIds?.length) {
		const me = guild.members.me;
		restored = snapshot.roleIds.filter((id) => {
			const role = guild.roles.cache.get(id);
			return (
				role &&
				!role.managed &&
				me &&
				role.position < me.roles.highest.position
			);
		});
		if (restored.length) {
			await member.roles
				.add(restored, "Unjailed: restoring roles")
				.catch((err) => log.warn(`Unjail role restore failed: ${err.message}`));
		}
		await prisma.jailRoleSnapshot
			.delete({
				where: { guildId_userId: { guildId: guild.id, userId: member.id } },
			})
			.catch(() => {});
	}

	const modCase = await createCase({
		prisma,
		guildId: guild.id,
		moderatorId: moderatorId || client.user?.id,
		targetId: member.id,
		type: "unjail",
		reason: reason || "No reason provided",
	});
	await logModCase(client, guild, modCase);
	return { hadJailRole, restored, case: modCase };
}

module.exports = {
	nextCaseNumber,
	createCase,
	formatDuration,
	parseDuration,
	renderTemplate,
	sendInvoke,
	sendModLog,
	logModCase,
	applyRole,
	removeRole,
	collectRestorableRoleIds,
	snapshotRoles,
	jailMember,
	unjailMember,
	warnCount,
	verbalWarnCount,
	caseTypeLabel,
	escalateWarn,
};