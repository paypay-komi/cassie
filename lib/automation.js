const { getLogger } = require("./logger");
const automod = require("./automod");
const { formatDurationShort } = require("./duration");
const { sendAutomodDm } = require("./automodDm");

const log = getLogger("Automation");

// ---- Antinuke ----

async function getAntinukeConfig(prisma, guildId) {
	return prisma.antinukeConfig.findUnique({
		where: { guildId },
		include: { modules: true },
	});
}

async function ensureAntinukeConfig(prisma, guildId) {
	return prisma.antinukeConfig.upsert({
		where: { guildId },
		create: { guildId },
		update: {},
		include: { modules: true },
	});
}

function isWhitelistedAntinuke(cfg, userId) {
	if (!cfg) return false;
	if (cfg.admins.includes(userId)) return true;
	if (cfg.whitelisted.includes(userId)) return true;
	return false;
}

function getModule(cfg, type) {
	if (!cfg || !cfg.modules) return null;
	return cfg.modules.find((m) => m.type === type) || null;
}

function isModuleEnabled(cfg, type) {
	const mod = getModule(cfg, type);
	return mod && mod.enabled;
}

const ANTINUKE_LABELS = { ban: "Mass ban", channel: "Channel deletion", role: "Role deletion" };

// Post an antinuke trigger to the module's log channel.
async function logAntinuke(guild, userId, mod, outcome) {
	if (!mod.logChannelId) return;
	const channel = guild.channels?.cache?.get(mod.logChannelId);
	if (!channel?.isTextBased?.()) return;
	const { buildMessage } = require("./v2Reply");
	const punishment = mod.punishment === "timeout"
		? `timeout (${formatDurationShort(mod.punishmentDuration || 3600)})`
		: mod.punishment;
	const text = [
		`### 🛡️ Antinuke triggered: ${ANTINUKE_LABELS[mod.type] || mod.type}`,
		`**User:** <@${userId}> (${userId})`,
		`**Punishment:** ${punishment}`,
		`**Result:** ${outcome}`,
	].join("\n");
	await channel.send(buildMessage(text, 0xe05252)).catch((err) => log.warn("Antinuke log failed: " + err.message));
}

async function punishAntinuke(client, guild, userId, mod) {
	const member = await guild.members.fetch(userId).catch(() => null);
	if (!member) {
		await logAntinuke(guild, userId, mod, "Skipped, the user is no longer in the server.");
		return;
	}

	const action = mod.punishment;
	const reason = "Antinuke automated punishment";
	let outcome = "Applied.";

	try {
		if (action === "ban") {
			await member.ban({ reason, deleteMessageSeconds: 0 });
		} else if (action === "kick") {
			await member.kick(reason);
		} else if (action === "timeout") {
			await member.timeout((mod.punishmentDuration || 3600) * 1000, reason);
		} else if (action === "strip") {
			const me = guild.members.me;
			const roles = member.roles.cache
				.filter((r) => r.id !== guild.id && me && r.position < me.roles.highest.position)
				.map((r) => r.id);
			if (roles.length) await member.roles.remove(roles, reason);
		}
	} catch (err) {
		log.warn("Punish failed: " + err.message);
		outcome = `Failed: ${err.message}`;
	}
	await logAntinuke(guild, userId, mod, outcome);
}

// ---- Antiraid ----

async function getAntiraidConfig(prisma, guildId) {
	return prisma.antiraidConfig.findUnique({
		where: { guildId },
		include: { modules: true },
	});
}

async function ensureAntiraidConfig(prisma, guildId) {
	return prisma.antiraidConfig.upsert({
		where: { guildId },
		create: { guildId },
		update: {},
		include: { modules: true },
	});
}

function isWhitelistedAntiraid(cfg, userId) {
	if (!cfg) return false;
	if (cfg.whitelisted.includes(userId)) return true;
	return false;
}

function getRaidModule(cfg, type) {
	if (!cfg || !cfg.modules) return null;
	return cfg.modules.find((m) => m.type === type) || null;
}

// ---- Automod ----

async function getAutomodConfig(prisma, guildId) {
	return prisma.automodConfig.findUnique({
		where: { guildId },
		include: {
			filters: true,
			regexes: true,
			exemptions: true,
			strikeConfig: true,
			roleOverrides: true,
			},
	});
}

async function ensureAutomodConfig(prisma, guildId) {
	return prisma.automodConfig.upsert({
		where: { guildId },
		create: { guildId },
		update: {},
		include: {
			filters: true,
			regexes: true,
			exemptions: true,
			strikeConfig: true,
			roleOverrides: true,
			},
	});
}

function isAutomodExempt(cfg, userId, channelId, roleIds) {
	if (!cfg || !cfg.exemptions) return false;
	const roles = new Set(
		Array.isArray(roleIds) ? roleIds : roleIds ? [roleIds] : [],
	);
	return cfg.exemptions.some((e) => {
		if (e.targetType === "user" && e.targetId === userId) return true;
		if (e.targetType === "channel" && e.targetId === channelId) return true;
		if (e.targetType === "role" && roles.has(e.targetId)) return true;
		if (e.userId && e.userId === userId) return true;
		if (e.channelId && e.channelId === channelId) return true;
		if (e.roleId && roles.has(e.roleId)) return true;
		return false;
	});
}

function getFilter(cfg, type) {
	if (!cfg || !cfg.filters) return null;
	return cfg.filters.find((f) => f.type === type) || null;
}

function isFilterEnabled(cfg, type) {
	const f = getFilter(cfg, type);
	return f && f.enabled;
}

function isAutomodIgnoredMember(member, guild) {
	if (!member) return true;
	if (guild?.ownerId && member.id === guild.ownerId) return true;
	const permissions = member.permissions;
	if (!permissions?.has) return false;
	return (
		permissions.has("Administrator") || permissions.has("ManageMessages")
	);
}

async function applyAutomodPunishments(
	client,
	guild,
	member,
	cfg,
	filterType,
	options = {},
) {
	const filter = getFilter(cfg, filterType);
	const source = [
		...automod.getEffectiveActions(cfg, filter),
		...(options.extraActions || []),
		options.escalation?.action,
	];
	const actions = automod.normalizeActions(source);
	const baseDuration = automod.getEffectiveDuration(cfg, filter);
	const duration =
		options.escalation?.action === "timeout" && options.escalation.duration
			? Number(options.escalation.duration)
			: baseDuration;
	const reason = options.reason || `Automod: ${filterType}`;
	const applied = [];

	if (client?.db?.stats?.incrementAutomodDetection) {
		await client.db.stats.incrementAutomodDetection().catch((err) => {
			log.warn(`Could not record automod detection: ${err.message}`);
		});
	}

	if (!member) return { actions: applied, primary: null, duration };

	const actionText = actions.length
		? actions
				.map((action) =>
					action === "timeout" && duration
						? `timeout (${formatDurationShort(duration)})`
						: action,
				)
				.join(", ")
		: "none";
	await sendAutomodDm(member, filter, {
		guild: guild.name,
		channel: options.channelId,
		reason: String(reason).replace(/^Automod:\s*/i, ""),
		action: actionText,
	});

	const prisma = client?.db?.prisma;
	const moderatorId = client?.user?.id;

	for (const action of actions) {
		try {
			if (action === "warn") {
				if (prisma) {
					const moderation = require("./moderation");
					await moderation.createCase({
						prisma,
						guildId: guild.id,
						moderatorId,
						targetId: member.id,
						type: "warn",
						reason,
					});
				}
				applied.push("warn");
			} else if (action === "timeout") {
				await member.timeout((duration || 3600) * 1000, reason);
				applied.push("timeout");
			} else if (action === "kick") {
				await member.kick(reason);
				applied.push("kick");
			} else if (action === "ban") {
				await member.ban({
					reason,
					deleteMessageSeconds: 60 * 60 * 24 * 7,
				});
				applied.push("ban");
			}
		} catch (err) {
			log.warn(`Automod ${action} failed: ${err.message}`);
		}
	}

	let primary = null;
	if (applied.includes("ban")) primary = "ban";
	else if (applied.includes("kick")) primary = "kick";
	else if (applied.includes("timeout")) primary = "timeout";
	else if (applied.includes("warn")) primary = "warn";

	return { actions: applied, primary, duration };
}

async function applyAutomodPunishment(client, guild, member, cfg, filterType) {
	const result = await applyAutomodPunishments(
		client,
		guild,
		member,
		cfg,
		filterType,
	);
	if (result.primary) return result.primary;
	const filter = getFilter(cfg, filterType);
	return automod.getEffectiveDeleteMessage(cfg, filter) ? "delete" : null;
}

async function recordAutomodStrike(prisma, cfg, guildId, userId, now = Date.now()) {
	if (!cfg?.strikesEnabled || !prisma) return null;

	try {
		const existing = await prisma.memberStrike.findUnique({
			where: { guildId_userId: { guildId, userId } },
		});
		const reset = Boolean(
			existing &&
				automod.shouldResetStrikes(cfg, existing.lastStrikeAt, now),
		);
		const current = reset ? 0 : existing?.strikes || 0;
		const next = automod.computeStrike(cfg, current);

		await prisma.memberStrike.upsert({
			where: { guildId_userId: { guildId, userId } },
			create: {
				guildId,
				userId,
				strikes: next.strikes,
				lastStrikeAt: new Date(now),
			},
			update: {
				strikes: next.strikes,
				lastStrikeAt: new Date(now),
			},
		});

		return { ...next, reset };
	} catch (err) {
		log.warn(`Automod strike update failed: ${err.message}`);
		return null;
	}
}

module.exports = {
	getAntinukeConfig, ensureAntinukeConfig, isWhitelistedAntinuke, getModule, isModuleEnabled, punishAntinuke,
	getAntiraidConfig, ensureAntiraidConfig, isWhitelistedAntiraid, getRaidModule,
	getAutomodConfig, ensureAutomodConfig, isAutomodExempt, getFilter, isFilterEnabled,
	isAutomodIgnoredMember, applyAutomodPunishments, applyAutomodPunishment,
	recordAutomodStrike,
};