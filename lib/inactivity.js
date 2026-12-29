// AI-assisted: member inactivity tracking and automatic purge engine.
//
// Pure helpers (clamps, classification, action resolution, exemptions) are kept
// side-effect free so they can be unit tested without a Discord client. The
// async helpers take a ready client + guild and perform the actual work.
const { MessageFlags } = require("discord.js");
const { getLogger } = require("./logger");
const moderation = require("./moderation");
const { resolveLogChannelId } = require("./automodLog");

const log = getLogger("Inactivity");

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_THRESHOLD_DAYS = 1;
const MAX_THRESHOLD_DAYS = 3650;
const MIN_INTERVAL_DAYS = 1;
const MAX_INTERVAL_DAYS = 90;
const MAX_BAN_DELETE_SECONDS = 604800; // Discord's 7 day maximum
const PURGE_DELAY_MS = 350; // pacing between members to be gentle on the REST API
const IGNORE_CACHE_TTL_MS = 15000;

const DEFAULT_THRESHOLD_DAYS = 14;
const DEFAULT_SCAN_INTERVAL_DAYS = 7;
const DEFAULT_BAN_DELETE_SECONDS = 604800;
const DEFAULT_NOTIFY_TEMPLATE =
	"You've been marked inactive in **{guild}**. You haven't been active for {days} days (the server threshold is {threshold} days). Please say hello or you may be removed from the server.";

function clampInt(value, fallback, min, max) {
	const n = Number.parseInt(value, 10);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

function clampThresholdDays(value) {
	return clampInt(value, DEFAULT_THRESHOLD_DAYS, MIN_THRESHOLD_DAYS, MAX_THRESHOLD_DAYS);
}

function clampIntervalDays(value) {
	return clampInt(value, DEFAULT_SCAN_INTERVAL_DAYS, MIN_INTERVAL_DAYS, MAX_INTERVAL_DAYS);
}

function clampBanDeleteSeconds(value) {
	return clampInt(value, DEFAULT_BAN_DELETE_SECONDS, 0, MAX_BAN_DELETE_SECONDS);
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

// The most recent of last message, last voice join, join date and the moment
// tracking started. trackingSince matters: activity columns only exist from the
// time monitoring was enabled, so we must never treat time before that as
// inactivity or a freshly enabled server would purge everyone.
function computeLastActive(activity, joinedAt, trackingSince) {
	const times = [];
	if (activity?.lastMessageAt) times.push(new Date(activity.lastMessageAt).getTime());
	if (activity?.lastVoiceAt) times.push(new Date(activity.lastVoiceAt).getTime());
	if (joinedAt) times.push(new Date(joinedAt).getTime());
	if (trackingSince) times.push(new Date(trackingSince).getTime());
	if (!times.length) return null;
	return new Date(Math.max(...times));
}

/** Pure classification of a member against the threshold. */
function classifyMember({ lastActiveAt, now = Date.now(), thresholdDays }) {
	const thresholdMs = clampThresholdDays(thresholdDays) * DAY_MS;
	const last = lastActiveAt ? new Date(lastActiveAt).getTime() : null;
	const inactiveMs = last ? now - last : Number.POSITIVE_INFINITY;
	return {
		inactive: inactiveMs >= thresholdMs,
		inactiveMs,
		inactiveDays: Number.isFinite(inactiveMs) ? Math.floor(inactiveMs / DAY_MS) : null,
	};
}

// Ban supersedes kick and jail; notify is independent.
function resolveActions(cfg) {
	const actions = [];
	if (cfg?.actionNotify) actions.push("notify");
	if (cfg?.actionBan) {
		actions.push("ban");
	} else {
		if (cfg?.actionJail) actions.push("jail");
		if (cfg?.actionKick) actions.push("kick");
	}
	return actions;
}

function isInactivityExempt({ member, cfg, exemptions, guild }) {
	if (!member) return { exempt: true, reason: "not a member" };
	if (member.user?.bot) return { exempt: true, reason: "bot" };
	if (guild?.ownerId && member.id === guild.ownerId) {
		return { exempt: true, reason: "server owner" };
	}
	if (cfg?.exemptStaff) {
		const permissions = member.permissions;
		if (permissions?.has?.("Administrator")) {
			return { exempt: true, reason: "administrator" };
		}
		if (permissions?.has?.("ManageMessages")) {
			return { exempt: true, reason: "manage messages" };
		}
	}
	for (const entry of exemptions || []) {
		if (entry.targetType === "user" && entry.targetId === member.id) {
			return { exempt: true, reason: "exempt user" };
		}
		if (entry.targetType === "role" && member.roles?.cache?.has(entry.targetId)) {
			return { exempt: true, reason: "exempt role" };
		}
	}
	return { exempt: false, reason: null };
}

function renderNotifyTemplate(template, vars) {
	const source = String(template || "").trim() || DEFAULT_NOTIFY_TEMPLATE;
	return source
		.replaceAll("{guild}", vars.guild ?? "")
		.replaceAll("{days}", String(vars.days ?? ""))
		.replaceAll("{threshold}", String(vars.threshold ?? ""))
		.replaceAll("{user}", vars.user ?? "");
}

function formatCounts(counts) {
	const parts = [];
	if (counts?.notified) parts.push(`${counts.notified} notified`);
	if (counts?.jailed) parts.push(`${counts.jailed} jailed`);
	if (counts?.kicked) parts.push(`${counts.kicked} kicked`);
	if (counts?.banned) parts.push(`${counts.banned} banned`);
	if (counts?.failed) parts.push(`${counts.failed} failed`);
	return parts.join(", ") || "no actions";
}

// ---- channel ignore cache (used by the message event) ----

const ignoreCache = new Map();

async function getIgnoreSet(prisma, guildId) {
	const cached = ignoreCache.get(guildId);
	const now = Date.now();
	if (cached && now - cached.at < IGNORE_CACHE_TTL_MS) return cached.ids;
	let ids = new Set();
	try {
		const cfg = await prisma.automodInactivityConfig.findUnique({
			where: { guildId },
			select: { ignoreChannelIds: true },
		});
		if (cfg?.ignoreChannelIds) ids = new Set(cfg.ignoreChannelIds);
	} catch {
		// config table may not be reachable; treat as no ignores
	}
	ignoreCache.set(guildId, { at: now, ids });
	return ids;
}

async function isIgnoredChannel(prisma, guildId, channelId, parentId) {
	if (!channelId) return false;
	const ids = await getIgnoreSet(prisma, guildId);
	if (!ids.size) return false;
	return ids.has(channelId) || (parentId ? ids.has(parentId) : false);
}

function invalidateIgnoreCache(guildId) {
	if (guildId) ignoreCache.delete(guildId);
	else ignoreCache.clear();
}

// ---- collection ----

async function collectInactiveMembers(client, guild, cfg, exemptions, now = Date.now()) {
	const prisma = client.db.prisma;
	const thresholdDays = clampThresholdDays(cfg?.thresholdDays);
	const members = await guild.members.fetch();
	const rows = await prisma.guildMemberActivity.findMany({
		where: { guildId: guild.id },
		select: { userId: true, lastMessageAt: true, lastVoiceAt: true },
	});
	const byUser = new Map(rows.map((row) => [row.userId, row]));
	// Never judge inactivity from before tracking existed. If the config has no
	// trackingSince yet, treat "now" as the start so nothing is flagged.
	const trackingSince = cfg?.trackingSince || now;

	const inactive = [];
	for (const member of members.values()) {
		if (member.user?.bot) continue;
		const exempt = isInactivityExempt({ member, cfg, exemptions, guild });
		if (exempt.exempt) continue;
		const activity = byUser.get(member.id);
		const lastActive = computeLastActive(
			activity,
			member.joinedAt || member.joinedTimestamp,
			trackingSince,
		);
		const cls = classifyMember({ lastActiveAt: lastActive, now, thresholdDays });
		if (!cls.inactive) continue;
		inactive.push({
			id: member.id,
			tag: member.user.tag,
			displayName: member.displayName,
			joinedAt: member.joinedAt,
			lastActiveAt: lastActive,
			inactiveDays: cls.inactiveDays,
		});
	}

	inactive.sort((a, b) => (b.inactiveDays ?? 0) - (a.inactiveDays ?? 0));
	return inactive;
}

async function buildPreview(client, guild, cfg, exemptions, now = Date.now()) {
	const members = await collectInactiveMembers(client, guild, cfg, exemptions, now);
	return { members, actions: resolveActions(cfg) };
}

// ---- enforcement ----

async function enforceMember(client, guild, member, entry, actions, cfg) {
	const prisma = client.db.prisma;
	const reason = `Inactivity purge (${entry.inactiveDays ?? "?"}d inactive)`;
	const result = {
		id: entry.id,
		tag: entry.tag,
		inactiveDays: entry.inactiveDays,
		lastActiveAt: entry.lastActiveAt,
		actions: [],
		errors: [],
	};

	for (const action of actions) {
		try {
			if (action === "notify") {
				const content = renderNotifyTemplate(cfg?.notifyTemplate, {
					guild: guild.name,
					days: entry.inactiveDays ?? "",
					threshold: clampThresholdDays(cfg?.thresholdDays),
				});
				await member.send({ content, allowedMentions: { parse: [] } });
				result.actions.push("notify");
			} else if (action === "jail") {
				await moderation.jailMember(client, guild, member, {
					reason,
					moderatorId: client.user?.id,
					source: "inactivity",
				});
				result.actions.push("jail");
			} else if (action === "kick") {
				await member.kick(reason);
				await moderation.createCase({
					prisma,
					guildId: guild.id,
					moderatorId: client.user?.id,
					targetId: member.id,
					type: "kick",
					reason,
				});
				result.actions.push("kick");
			} else if (action === "ban") {
				await member.ban({
					reason,
					deleteMessageSeconds: clampBanDeleteSeconds(cfg?.banDeleteSeconds),
				});
				await moderation.createCase({
					prisma,
					guildId: guild.id,
					moderatorId: client.user?.id,
					targetId: member.id,
					type: "ban",
					reason,
				});
				result.actions.push("ban");
			}
		} catch (err) {
			result.errors.push(`${action}: ${err.message}`);
			log.warn(`Inactivity ${action} failed for ${entry.tag}: ${err.message}`);
		}
	}

	return result;
}

async function sendInactivityReport(guild, cfg, { members, counts, actions, trigger, fallbackChannelId = null }) {
	const channelId = resolveLogChannelId({ logChannelId: fallbackChannelId }, cfg || {});
	if (!channelId) return;
	try {
		const channel = await guild.channels.fetch(channelId).catch(() => null);
		if (!channel?.isTextBased()) return;
		const lines = [
			`**Inactivity ${trigger} purge**`,
			`Actions: ${actions.join(", ") || "none"}`,
			`Inactive members: ${members.length} (${formatCounts(counts)})`,
		];
		const sample = members
			.slice(0, 20)
			.map(
				(m) =>
					`• ${m.tag} (${m.inactiveDays ?? "?"}d) — ${
						m.errors?.length
							? `errors: ${m.errors.join("; ")}`
							: m.actions?.join(", ") || "no action"
					}`,
			);
		if (sample.length) lines.push(sample.join("\n"));
		if (members.length > 20) lines.push(`…and ${members.length - 20} more.`);
		await channel.send({
			content: lines.join("\n").slice(0, 1900),
			allowedMentions: { parse: [] },
			flags: MessageFlags.SuppressEmbeds,
		});
	} catch (err) {
		log.warn(`Inactivity log failed in ${guild.id}: ${err.message}`);
	}
}

async function runInactivityPurge(
	client,
	guild,
	cfg,
	exemptions,
	{ trigger = "manual", now = Date.now() } = {},
) {
	const prisma = client.db.prisma;
	const members = await collectInactiveMembers(client, guild, cfg, exemptions, now);
	const actions = resolveActions(cfg);
	const counts = { notified: 0, jailed: 0, kicked: 0, banned: 0, failed: 0 };

	if (!actions.length) {
		return { members, actions, counts, scanId: null };
	}

	const scan = await prisma.inactivityScan.create({
		data: {
			guildId: guild.id,
			trigger,
			status: "running",
			totalInactive: members.length,
		},
	});

	const results = [];
	try {
		for (const entry of members) {
			const member = await guild.members.fetch(entry.id).catch(() => null);
			if (!member) {
				results.push({
					id: entry.id,
					tag: entry.tag,
					inactiveDays: entry.inactiveDays,
					actions: [],
					errors: ["left the server"],
				});
				counts.failed += 1;
				continue;
			}
			const result = await enforceMember(client, guild, member, entry, actions, cfg);
			results.push(result);
			if (result.actions.includes("notify")) counts.notified += 1;
			if (result.actions.includes("jail")) counts.jailed += 1;
			if (result.actions.includes("kick")) counts.kicked += 1;
			if (result.actions.includes("ban")) counts.banned += 1;
			if (result.errors.length) counts.failed += 1;
			await sleep(PURGE_DELAY_MS);
		}

		await prisma.inactivityScan.update({
			where: { id: scan.id },
			data: {
				status: "completed",
				finishedAt: new Date(),
				...counts,
				members: results,
			},
		});
	} catch (err) {
		log.error(`Inactivity purge failed for ${guild.id}: ${err.message}`);
		await prisma.inactivityScan
			.update({
				where: { id: scan.id },
				data: { status: "failed", finishedAt: new Date(), members: results },
			})
			.catch(() => {});
		throw err;
	}

	// "Server default" falls back to the main automod log channel.
	let fallbackChannelId = null;
	if (!cfg?.logDisabled && !cfg?.logChannelId && prisma.automodConfig) {
		const automodCfg = await prisma.automodConfig
			.findUnique({ where: { guildId: guild.id }, select: { logChannelId: true } })
			.catch(() => null);
		fallbackChannelId = automodCfg?.logChannelId || null;
	}
	await sendInactivityReport(guild, cfg, {
		fallbackChannelId,
		members: results,
		counts,
		actions,
		trigger,
	});

	return { members, actions, counts, scanId: scan.id };
}

function computeNextScanAt(intervalDays, from = new Date()) {
	return new Date(from.getTime() + clampIntervalDays(intervalDays) * DAY_MS);
}

async function loadConfig(prisma, guildId) {
	const [config, exemptions] = await Promise.all([
		prisma.automodInactivityConfig.findUnique({ where: { guildId } }),
		prisma.automodInactivityExemption.findMany({ where: { guildId } }),
	]);
	return { config, exemptions };
}

function serializeMember(entry) {
	return {
		...entry,
		joinedAt: entry.joinedAt ? new Date(entry.joinedAt).toISOString() : null,
		lastActiveAt: entry.lastActiveAt
			? new Date(entry.lastActiveAt).toISOString()
			: null,
	};
}

// Atomically claim a guild so two scans can never overlap. Stale claims
// (crashed runs) are reclaimed after 30 minutes.
async function claimGuild(prisma, guildId) {
	const staleBefore = new Date(Date.now() - 30 * 60 * 1000);
	const res = await prisma.automodInactivityConfig.updateMany({
		where: {
			guildId,
			OR: [{ running: false }, { runningStartedAt: { lt: staleBefore } }],
		},
		data: { running: true, runningStartedAt: new Date() },
	});
	return res.count === 1;
}

async function runForGuild(client, guildId, { trigger = "manual" } = {}) {
	const prisma = client.db.prisma;
	const { config, exemptions } = await loadConfig(prisma, guildId);
	const guild = client.guilds.cache.get(guildId);
	if (!guild) {
		// The bot may have been removed while a scan was still scheduled. Push
		// the next attempt out so the scheduler does not warn every tick.
		if (config) {
			await prisma.automodInactivityConfig
				.update({
					where: { guildId },
					data: {
						nextScanAt: computeNextScanAt(config.scanIntervalDays),
						lastRunStatus: "guild_unavailable",
					},
				})
				.catch(() => {});
		}
		return { ok: false, error: "guild_unavailable" };
	}
	if (!config?.enabled) return { ok: false, error: "disabled" };
	if (!resolveActions(config).length) return { ok: false, error: "no_actions" };

	// Safety net: a config that has never recorded a tracking start (e.g. one
	// enabled before this column existed) must not purge on pre-tracking
	// history. Stamp it now and skip this cycle.
	if (!config.trackingSince) {
		await prisma.automodInactivityConfig
			.update({ where: { guildId }, data: { trackingSince: new Date() } })
			.catch(() => {});
		return { ok: false, error: "initialized" };
	}

	if (!(await claimGuild(prisma, guildId))) {
		return { ok: false, error: "already_running" };
	}

	try {
		const result = await runInactivityPurge(client, guild, config, exemptions, {
			trigger,
		});
		await prisma.automodInactivityConfig.update({
			where: { guildId },
			data: {
				running: false,
				runningStartedAt: null,
				lastScanAt: new Date(),
				nextScanAt: computeNextScanAt(config.scanIntervalDays),
				lastRunStatus: "completed",
			},
		});
		return {
			ok: true,
			actions: result.actions,
			counts: result.counts,
			scanId: result.scanId,
			members: result.members.map(serializeMember),
		};
	} catch (err) {
		await prisma.automodInactivityConfig
			.update({
				where: { guildId },
				data: {
					running: false,
					runningStartedAt: null,
					lastRunStatus: "failed",
					// Push the next run out so a persistent failure does not
					// retry every scheduler tick.
					nextScanAt: computeNextScanAt(config.scanIntervalDays),
				},
			})
			.catch(() => {});
		return { ok: false, error: err.message };
	}
}

async function previewForGuild(client, guildId, { now } = {}) {
	const guild = client.guilds.cache.get(guildId);
	if (!guild) return { ok: false, error: "guild_unavailable" };
	const { config, exemptions } = await loadConfig(client.db.prisma, guildId);
	const preview = await buildPreview(client, guild, config || {}, exemptions, now);
	return {
		ok: true,
		actions: preview.actions,
		members: preview.members.map(serializeMember),
	};
}

async function releaseForGuild(client, guildId, userId, { reason, moderatorId } = {}) {
	const guild = client.guilds.cache.get(guildId);
	if (!guild) return { ok: false, error: "guild_unavailable" };
	const member = await guild.members.fetch(userId).catch(() => null);
	if (!member) return { ok: false, error: "member_unavailable" };
	const result = await moderation.unjailMember(client, guild, member, {
		reason: reason || "Released from inactivity jail",
		moderatorId: moderatorId || client.user?.id,
	});
	return {
		ok: true,
		hadJailRole: result.hadJailRole,
		restored: result.restored,
		caseNumber: result.case?.caseNumber ?? null,
	};
}

module.exports = {
	DAY_MS,
	DEFAULT_THRESHOLD_DAYS,
	DEFAULT_SCAN_INTERVAL_DAYS,
	DEFAULT_BAN_DELETE_SECONDS,
	MAX_THRESHOLD_DAYS,
	MAX_INTERVAL_DAYS,
	MAX_BAN_DELETE_SECONDS,
	DEFAULT_NOTIFY_TEMPLATE,
	clampInt,
	clampThresholdDays,
	clampIntervalDays,
	clampBanDeleteSeconds,
	computeLastActive,
	classifyMember,
	resolveActions,
	isInactivityExempt,
	renderNotifyTemplate,
	formatCounts,
	getIgnoreSet,
	isIgnoredChannel,
	invalidateIgnoreCache,
	collectInactiveMembers,
	buildPreview,
	enforceMember,
	runInactivityPurge,
	computeNextScanAt,
	loadConfig,
	claimGuild,
	runForGuild,
	previewForGuild,
	releaseForGuild,
};
