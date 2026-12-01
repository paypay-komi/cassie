// AI-assisted: honeypot trap channels. Anyone who posts in a configured
// channel gets a configurable punishment (warn/verbal/timeout/kick/jail/
// softban/hardban/ban). Guild-wide user/role exemptions are honored, and the
// offending message is optionally deleted. Config is cached per guild so the
// message-create hot path does not hit the database on every message.
const { getLogger } = require("./logger");
const moderation = require("./moderation");

const log = getLogger("Honeypot");

const ACTIONS = Object.freeze([
	"warn",
	"verbalwarn",
	"timeout",
	"kick",
	"jail",
	"softban",
	"hardban",
	"ban",
]);
const ACTION_SET = new Set(ACTIONS);

const CACHE_TTL_MS = 5 * 60 * 1000;
const guildCache = new Map();

function normalizeAction(value) {
	const action = String(value || "").toLowerCase();
	return ACTION_SET.has(action) ? action : "warn";
}

function clampInt(value, fallback, min, max) {
	const n = Number.parseInt(value, 10);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

function invalidateGuild(guildId) {
	if (guildId) guildCache.delete(String(guildId));
}

function isExempt(cfg, member, exemptions) {
	if (!member) return true;
	if (member.user?.bot && !cfg.includeBots) return true;
	const roles =
		member.roles?.cache && typeof member.roles.cache.keys === "function"
			? [...member.roles.cache.keys()]
			: [];
	for (const e of exemptions || []) {
		if (e.targetType === "user" && e.targetId === member.id) return true;
		if (e.targetType === "role" && roles.includes(e.targetId)) return true;
	}
	return false;
}

async function loadGuildConfig(prisma, guildId) {
	const [channels, exemptions] = await Promise.all([
		prisma.honeypotChannel.findMany({ where: { guildId } }),
		prisma.honeypotExemption.findMany({ where: { guildId } }),
	]);
	const byChannel = new Map();
	for (const row of channels) byChannel.set(row.channelId, row);
	const entry = { byChannel, exemptions, at: Date.now() };
	guildCache.set(guildId, entry);
	return entry;
}

async function resolveConfig(prisma, guildId, channelId) {
	let entry = guildCache.get(guildId);
	if (!entry || Date.now() - entry.at > CACHE_TTL_MS) {
		entry = await loadGuildConfig(prisma, guildId);
	}
	return {
		cfg: entry.byChannel.get(channelId) || null,
		exemptions: entry.exemptions,
	};
}

function describeAction(action, cfg = {}) {
	switch (action) {
		case "warn":
			return "warned";
		case "verbalwarn":
			return "verbally warned";
		case "timeout": {
			const seconds = clampInt(cfg.timeoutSeconds, 3600, 1, 2419200);
			return `timed out for ${moderation.formatDuration(seconds)}`;
		}
		case "kick":
			return "kicked";
		case "jail":
			return "jailed";
		case "softban":
			return "softbanned";
		case "hardban":
			return "banned and their recent messages purged";
		case "ban":
			return "banned";
		default:
			return action;
	}
}

async function applyAction(client, guild, member, cfg) {
	const prisma = client.db.prisma;
	const action = normalizeAction(cfg.action);
	const reason =
		(cfg.reason && String(cfg.reason).trim()) ||
		"Honeypot: posted in a protected trap channel";
	const moderatorId = client.user?.id;
	const wantCase = cfg.createCase !== false;
	const result = { action, ok: true, error: null, case: null };

	const recordCase = async (type, duration) => {
		try {
			return await moderation.createCase({
				prisma,
				guildId: guild.id,
				moderatorId,
				targetId: member.id,
				type,
				reason,
				duration,
			});
		} catch (err) {
			log.warn(`Honeypot case (${type}) failed: ${err.message}`);
			return null;
		}
	};

	try {
		if (action === "warn" || action === "verbalwarn") {
			result.case = await recordCase(
				action === "verbalwarn" ? "verbal_warn" : "warn",
			);
		} else if (action === "timeout") {
			const seconds = clampInt(cfg.timeoutSeconds, 3600, 1, 2419200);
			await member.timeout(seconds * 1000, reason);
			if (wantCase) result.case = await recordCase("timeout", seconds);
		} else if (action === "kick") {
			await member.kick(reason);
			if (wantCase) result.case = await recordCase("kick");
		} else if (action === "jail") {
			const jail = await moderation.jailMember(client, guild, member, {
				reason,
				moderatorId,
				source: "honeypot",
			});
			result.case = jail?.case || null;
		} else if (action === "softban") {
			await member.ban({ deleteMessageSeconds: 604800, reason });
			await guild.members
				.unban(member.id, "Honeypot softban complete")
				.catch(() => {});
			if (wantCase) result.case = await recordCase("softban");
		} else if (action === "hardban" || action === "ban") {
			await member.ban({ deleteMessageSeconds: 604800, reason });
			if (wantCase) result.case = await recordCase(action);
		}
	} catch (err) {
		result.ok = false;
		result.error = err.message;
		log.warn(`Honeypot ${action} failed in ${guild.id}: ${err.message}`);
	}
	return result;
}

async function notify(client, guild, member, cfg, result) {
	const what = describeAction(result.action, cfg);
	if (cfg.notifyDm !== false) {
		await member
			.send({
				content: `You were ${what} in **${guild.name}** after posting in a protected channel.`,
				allowedMentions: { parse: [] },
			})
			.catch(() => {});
	}
	if (cfg.alertChannelId) {
		const channel =
			guild.channels.cache.get(cfg.alertChannelId) ||
			(await guild.channels.fetch(cfg.alertChannelId).catch(() => null));
		if (channel && typeof channel.send === "function") {
			await channel
				.send({
					content: `Honeypot triggered: <@${member.id}> (${
						member.user?.tag || member.id
					}) was ${what}.`,
					allowedMentions: { parse: [] },
				})
				.catch(() => {});
		}
	}
}

async function handleMessage(client, message) {
	const prisma = client?.db?.prisma;
	if (!prisma || !message?.guild || !message.channel) return { handled: false };

	const guild = message.guild;
	const { cfg, exemptions } = await resolveConfig(
		prisma,
		guild.id,
		message.channel.id,
	);
	if (!cfg || !cfg.enabled) return { handled: false };

	if (message.author?.id && message.author.id === client.user?.id) {
		return { handled: false };
	}

	const member =
		message.member ||
		(await guild.members.fetch(message.author.id).catch(() => null));
	if (!member) return { handled: false };

	if (isExempt(cfg, member, exemptions)) return { handled: false, exempt: true };

	let deleted = false;
	if (cfg.deleteMessage !== false) {
		deleted = await message
			.delete()
			.then(() => true)
			.catch(() => false);
	}

	const result = await applyAction(client, guild, member, cfg);
	await notify(client, guild, member, cfg, result);
	log.info(
		`Honeypot ${result.action} in ${guild.name}: ${
			message.author?.tag || message.author?.id
		} (${result.ok ? "applied" : "failed: " + result.error})`,
	);
	return { handled: true, deleted, ...result };
}

module.exports = {
	ACTIONS,
	normalizeAction,
	clampInt,
	invalidateGuild,
	isExempt,
	describeAction,
	applyAction,
	handleMessage,
};
