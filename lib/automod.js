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
const IMAGE_FILTER_TYPES = Object.freeze(["gore"]);
const IMPLEMENTED_FILTER_TYPES = Object.freeze([
	...CORE_FILTER_TYPES,
	...IMAGE_FILTER_TYPES,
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

function testLinks(content, filter) {
	const urls = extractUrls(content);
	if (!urls.length) return false;
	const whitelist = (filter?.whitelisted || []).filter(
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

async function ensureConfig(prisma, guildId) {
	return prisma.automodConfig.upsert({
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
	testCaps,
	testLinks,
	testInvites,
	testMassMention,
	testRoleMention,
	extractRoleMentions,
	testKeyword,
	checkSpamTracker,
	ensureConfig,
};
