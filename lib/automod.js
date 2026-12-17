// AI-assisted: shared automod constants, punishment resolution, strike math,
// and pure message-filter checks. Runtime events and API validation use these
// helpers so the dashboard and bot cannot drift apart.
const MEMBER_ACTIONS = Object.freeze(["warn", "timeout", "kick", "ban"]);
const CORE_FILTER_TYPES = Object.freeze([
	"keyword",
	"caps",
	"invites",
	"links",
	"massmention",
	"mentions",
	"spam",
	"crosschannel",
	"accountage",
	"noavatar",
	"nojoinmessage",
]);
const MESSAGE_FILTER_TYPES = Object.freeze([
	"keyword",
	"caps",
	"invites",
	"links",
	"massmention",
	"mentions",
	"spam",
]);
const IMAGE_FILTER_TYPES = Object.freeze(["gore", "aiimage"]);
const JOIN_FILTER_TYPES = Object.freeze([
	"accountage",
	"noavatar",
	"nojoinmessage",
]);
const REACTION_FILTER_TYPES = Object.freeze(["reactions"]);
const IMPLEMENTED_FILTER_TYPES = Object.freeze([
	...CORE_FILTER_TYPES,
	...IMAGE_FILTER_TYPES,
	...REACTION_FILTER_TYPES,
]);
const ADVANCED_FILTER_TYPES = Object.freeze([
	"emoji",
	"images",
	"malicious",
	"musicfiles",
	"nicknames",
	"nsfw",
	"repetition",
	"spoilers",
	"walloftext",
]);

function clampInt(value, fallback, min, max) {
	const n = Number.parseInt(value, 10);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

function normalizeActions(actions, legacy) {
	let list = Array.isArray(actions) ? actions : [];
	if (!list.length && legacy && legacy !== "delete") list = [legacy];

	const unique = [];
	for (const raw of list) {
		const action = String(raw || "").toLowerCase();
		if (!MEMBER_ACTIONS.includes(action) || unique.includes(action)) continue;
		unique.push(action);
	}

	if (unique.includes("ban")) {
		return MEMBER_ACTIONS.filter(
			(action) => unique.includes(action) && (action === "warn" || action === "ban"),
		);
	}
	if (unique.includes("kick")) {
		return MEMBER_ACTIONS.filter(
			(action) => unique.includes(action) && (action === "warn" || action === "kick"),
		);
	}
	return MEMBER_ACTIONS.filter((action) => unique.includes(action));
}

function validateActions(actions) {
	if (!Array.isArray(actions)) return "Punishments must be an array.";
	const seen = new Set();
	for (const raw of actions) {
		const action = String(raw || "").toLowerCase();
		if (!MEMBER_ACTIONS.includes(action)) {
			return `Unknown punishment: ${raw}.`;
		}
		if (seen.has(action)) return `Duplicate punishment: ${action}.`;
		seen.add(action);
	}
	if (seen.has("ban") && (seen.has("kick") || seen.has("timeout"))) {
		return "Ban cannot be combined with kick or timeout.";
	}
	if (seen.has("kick") && seen.has("timeout")) {
		return "Kick cannot be combined with timeout.";
	}
	return null;
}

function legacyPunishment(actions, deleteMessage) {
	const normalized = normalizeActions(actions);
	if (normalized.length) return normalized[0];
	return deleteMessage ? "delete" : null;
}

function getEffectiveActions(cfg, filter) {
	if (filter?.punishmentsOverride) {
		return normalizeActions(filter.punishments);
	}
	return normalizeActions(cfg?.punishments, cfg?.punishment);
}

function getEffectiveDeleteMessage(cfg, filter) {
	if (filter && filter.deleteMessage !== null && filter.deleteMessage !== undefined) {
		return Boolean(filter.deleteMessage);
	}
	if (cfg && cfg.deleteMessage !== null && cfg.deleteMessage !== undefined) {
		return Boolean(cfg.deleteMessage);
	}
	return (filter?.punishment || cfg?.punishment) === "delete";
}

function getEffectiveDuration(cfg, filter) {
	const own = filter?.punishmentsOverride ? filter?.punishmentDuration : null;
	const duration = own ?? cfg?.punishmentDuration;
	const n = Number.parseInt(duration, 10);
	return Number.isFinite(n) && n > 0 ? n : 0;
}

function shouldResetStrikes(cfg, lastStrikeAt, now = Date.now()) {
	const hours = Number(cfg?.strikeDecayHours);
	if (!lastStrikeAt || !Number.isFinite(hours) || hours <= 0) return false;
	return now - new Date(lastStrikeAt).getTime() >= hours * 3600 * 1000;
}

function computeStrike(cfg, currentStrikes = 0) {
	const strikes = Math.max(0, Number(currentStrikes) || 0) + 1;
	const rows = Array.isArray(cfg?.strikeConfig) ? cfg.strikeConfig : [];
	let escalation =
		rows.find((row) => {
			const action = String(row?.action || "").toLowerCase();
			return Number(row?.strikes) === strikes && MEMBER_ACTIONS.includes(action);
		}) || null;

	if (!escalation) {
		const max = Number(cfg?.maxStrikes);
		if (Number.isFinite(max) && max > 0 && strikes >= max) {
			escalation = { action: "ban", duration: null, strikes, automatic: true };
		}
	}

	return { strikes, escalation };
}

function testAccountAge(user, filter, now = Date.now()) {
	const minimum = clampInt(filter?.threshold, 7, 1, 3650);
	const created = user?.createdAt ? new Date(user.createdAt).getTime() : NaN;
	if (!Number.isFinite(created)) return false;
	return now - created < minimum * 24 * 60 * 60 * 1000;
}

function isDefaultAvatar(user) {
	return Boolean(user && !user.bot && !user.avatar);
}

// Discord shows one of its default avatars when a user has not uploaded a
// custom profile picture. The toggle lets a server ignore those defaults.
function testNoAvatar(user, filter) {
	if (!isDefaultAvatar(user)) return false;
	return filter?.matchDefaultAvatar !== false;
}

function getJoinGraceSeconds(filter) {
	return clampInt(filter?.window, 3600, 60, 2592000);
}

function extractUrls(content) {
	return String(content || "").match(/(?:https?:\/\/|www\.)[^\s<>()]+/gi) || [];
}

function testCaps(content, filter) {
	const letters = String(content || "")
		.replace(/(?:https?:\/\/|www\.)\S+/gi, " ")
		.replace(/[^A-Za-z]/g, "");
	const minimum = clampInt(filter?.threshold, 10, 2, 1000);
	if (letters.length < minimum) return false;
	const upper = letters.replace(/[^A-Z]/g, "").length;
	return upper / letters.length >= 0.7;
}

function normalizeHostEntry(entry) {
	const value = String(entry || "")
		.trim()
		.toLowerCase()
		.replace(/^https?:\/\//, "")
		.split("/")[0]
		.split(":")[0]
		.replace(/^www\./, "")
		.replace(/[.,;:!?]+$/, "");
	return value;
}

function getUrlHost(raw) {
	const text = String(raw || "").trim();
	if (!text) return "";
	try {
		const parsed = new URL(
			/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`,
		);
		return parsed.hostname
			.toLowerCase()
			.replace(/^www\./, "")
			.replace(/[.,;:!?]+$/, "");
	} catch {
		return "";
	}
}

function hostAllowed(host, entry) {
	const allowed = normalizeHostEntry(entry);
	if (!host || !allowed) return false;
	return host === allowed || host.endsWith(`.${allowed}`);
}

// Discord's GIF picker posts these as plain links, so a gif alone should never
// trip the links filter. Discord's own CDN only counts when the file is a gif.
const GIF_HOSTS = Object.freeze(["tenor.com", "giphy.com", "klipy.com"]);
const DISCORD_MEDIA_HOSTS = Object.freeze([
	"cdn.discordapp.com",
	"media.discordapp.net",
]);

function isGifUrl(raw) {
	const host = getUrlHost(raw);
	if (!host) return false;
	if (GIF_HOSTS.some((entry) => hostAllowed(host, entry))) return true;
	if (!DISCORD_MEDIA_HOSTS.includes(host)) return false;
	try {
		const text = String(raw).trim();
		const parsed = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
		return parsed.pathname.toLowerCase().endsWith(".gif");
	} catch {
		return false;
	}
}

function testLinks(content, filter, extraAllowed = []) {
	const urls = extractUrls(content).filter((url) => !isGifUrl(url));
	if (!urls.length) return false;
	const whitelist = [...(filter?.whitelisted || []), ...extraAllowed].filter(
		(entry) => normalizeHostEntry(entry) !== "",
	);
	if (!whitelist.length) return true;
	return urls.some((url) => {
		const host = getUrlHost(url);
		return !whitelist.some((entry) => hostAllowed(host, entry));
	});
}

function testInvites(content) {
	return /(?:^|[^a-z0-9.-])(?:discord\.gg|discord(?:app)?\.com\/invite)\/[a-z0-9-]+/i.test(
		String(content || ""),
	);
}

function testMassMention(content, filter) {
	const text = String(content || "");
	if (/(?:^|[^\w@])@(?:everyone|here)\b/i.test(text)) return true;
	const mentions = text.match(/<@!?&?\d+>/g) || [];
	return mentions.length >= clampInt(filter?.threshold, 5, 2, 100);
}

function extractRoleMentions(content) {
	const text = String(content || "");
	return [...text.matchAll(/<@&(\d+)>/g)].map((match) => match[1]);
}

function testRoleMention(
	content,
	filter,
	userId,
	roleIds = [],
	mentionedRoleIds = [],
) {
	const protectedIds = new Set(filter?.protectedRoleIds || []);
	if (!protectedIds.size) return false;

	const mentioned = new Set([
		...extractRoleMentions(content),
		...(mentionedRoleIds || []),
	]);
	if (![...mentioned].some((id) => protectedIds.has(id))) return false;

	if ((filter?.allowedUserIds || []).includes(userId)) return false;
	const allowedRoles = new Set(filter?.allowedRoleIds || []);
	return !(roleIds || []).some((id) => allowedRoles.has(id));
}

function testKeyword(content, filter) {
	const blacklist = (filter?.blacklisted || [])
		.map((word) => String(word).trim().toLowerCase())
		.filter(Boolean);
	if (!blacklist.length) return false;

	let normalized = String(content || "").toLowerCase();
	for (const word of filter?.whitelisted || []) {
		const safe = String(word).trim().toLowerCase();
		if (safe) normalized = normalized.split(safe).join(" ");
	}
	return blacklist.some((word) => normalized.includes(word));
}

// Reaction emojis can be matched by unicode char, custom name, id, or the
// <:name:id> / :name: forms. Returns the matching blacklist entry or null.
function reactionCandidates(emoji) {
	const out = new Set();
	const name = emoji?.name ? String(emoji.name) : "";
	const id = emoji?.id ? String(emoji.id) : "";
	if (name) {
		out.add(name.toLowerCase());
		const stripped = name.replace(/\uFE0F/g, "").toLowerCase();
		if (stripped) out.add(stripped);
	}
	if (id) out.add(id.toLowerCase());
	if (id && name) {
		out.add(`<:${name}:${id}>`.toLowerCase());
		out.add(`<a:${name}:${id}>`.toLowerCase());
		out.add(`:${name}:`.toLowerCase());
	}
	return out;
}

function matchesBannedReaction(emoji, blacklist) {
	if (!Array.isArray(blacklist) || !blacklist.length) return null;
	const candidates = reactionCandidates(emoji);
	if (!candidates.size) return null;
	for (const raw of blacklist) {
		let entry = String(raw || "").trim().toLowerCase();
		if (!entry) continue;
		if (candidates.has(entry)) return raw;
		entry = entry.replace(/\uFE0F/g, "");
		if (entry && candidates.has(entry)) return raw;
	}
	return null;
}

function checkSpamTracker(entry, filter, messageId, now = Date.now()) {
	const max = clampInt(filter?.threshold, 5, 2, 100);
	const windowMs = clampInt(filter?.window, 5, 1, 300) * 1000;
	const next =
		!entry || now - entry.firstAt > windowMs
			? { count: 1, firstAt: now, ids: [messageId] }
			: {
					count: entry.count + 1,
					firstAt: entry.firstAt,
					ids: [...entry.ids, messageId].slice(-max),
				};
	return { entry: next, triggered: next.count >= max };
}

const ROLE_OVERRIDE_MODES = ["exempt", "only", "allow"];

// Per-role automod overrides. A rule targets a filter type (or "regex:<name>").
//   exempt: the role bypasses the filter entirely.
//   only:   the filter applies ONLY to members with the role.
//   allow:  (links) extra domains the role is allowed to post.
function resolveRoleOverride(overrides, filterType, roleIds) {
	const roles = new Set(
		Array.isArray(roleIds) ? roleIds : roleIds ? [roleIds] : [],
	);
	const rules = (Array.isArray(overrides) ? overrides : []).filter(
		(rule) => rule?.filterType === filterType,
	);
	const exempt = rules.some(
		(rule) => rule.mode === "exempt" && roles.has(rule.roleId),
	);
	const onlyRules = rules.filter((rule) => rule.mode === "only");
	const onlyMatched = onlyRules.some((rule) => roles.has(rule.roleId));
	const allowedDomains = [];
	for (const rule of rules) {
		if (rule.mode !== "allow" || !roles.has(rule.roleId)) continue;
		for (const value of rule.values || []) {
			if (value) allowedDomains.push(value);
		}
	}
	const only = onlyRules.length > 0;
	return {
		exempt,
		only,
		onlyMatched,
		allowedDomains,
		skip: exempt || (only && !onlyMatched),
	};
}

function regexOverrideKey(name) {
	return `regex:${name}`;
}

const NOTIFY_PING_TARGETS = ["none", "user", "role", "here", "everyone"];
const DEFAULT_DM_MESSAGE =
	"Automod in {guild}: {reason}. Action taken: {action}.";

function formatDmMessage(filter, vars = {}) {
	const template =
		String(filter?.dmMessage || "").trim() || DEFAULT_DM_MESSAGE;
	return template
		.replace(/\{guild\}/gi, vars.guild || "this server")
		.replace(/\{channel\}/gi, vars.channel ? `<#${vars.channel}>` : "")
		.replace(/\{reason\}/gi, vars.reason || "a filter was triggered")
		.replace(/\{action\}/gi, vars.action || "none")
		.slice(0, 2000);
}

function formatNotifyMessage(filter, vars = {}) {
	const template = String(filter?.notifyMessage || "").trim();
	if (!template) return null;
	return template
		.replace(/\{user\}/gi, vars.user ? `<@${vars.user}>` : "")
		.replace(/\{channel\}/gi, vars.channel ? `<#${vars.channel}>` : "")
		.replace(/\{reason\}/gi, vars.reason || "")
		.slice(0, 2000);
}

function notifyMentions(filter, userId) {
	const ping = NOTIFY_PING_TARGETS.includes(filter?.notifyPing)
		? filter.notifyPing
		: "none";
	const allowedMentions = { parse: [], users: [], roles: [] };
	let prefix = "";
	if (ping === "user" && userId) {
		prefix = `<@${userId}>`;
		allowedMentions.users.push(userId);
	} else if (ping === "role" && filter?.notifyRoleId) {
		prefix = `<@&${filter.notifyRoleId}>`;
		allowedMentions.roles.push(filter.notifyRoleId);
	} else if (ping === "here") {
		prefix = "@here";
		allowedMentions.parse.push("everyone");
	} else if (ping === "everyone") {
		prefix = "@everyone";
		allowedMentions.parse.push("everyone");
	}
	return { prefix, allowedMentions };
}

async function ensureConfig(prisma, guildId) {	return prisma.automodConfig.upsert({
		where: { guildId },
		create: { guildId },
		update: {},
	});
}

module.exports = {
	MEMBER_ACTIONS,
	CORE_FILTER_TYPES,
	MESSAGE_FILTER_TYPES,
	IMAGE_FILTER_TYPES,
	JOIN_FILTER_TYPES,
	REACTION_FILTER_TYPES,
	IMPLEMENTED_FILTER_TYPES,
	ADVANCED_FILTER_TYPES,
	clampInt,
	normalizeActions,
	validateActions,
	legacyPunishment,
	getEffectiveActions,
	getEffectiveDeleteMessage,
	getEffectiveDuration,
	shouldResetStrikes,
	computeStrike,
	extractUrls,
	testAccountAge,
	isDefaultAvatar,
	testNoAvatar,
	getJoinGraceSeconds,
	testCaps,
	testLinks,
	isGifUrl,
	testInvites,
	testMassMention,
	testRoleMention,
	extractRoleMentions,
	testKeyword,
	matchesBannedReaction,
	checkSpamTracker,
	resolveRoleOverride,
	regexOverrideKey,
	ROLE_OVERRIDE_MODES,
	NOTIFY_PING_TARGETS,
	DEFAULT_DM_MESSAGE,
	formatDmMessage,
	formatNotifyMessage,
	notifyMentions,
	ensureConfig,
};
