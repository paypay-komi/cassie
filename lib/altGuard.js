// AI-assisted: alt-guard engine (consented verification, alt-account and
// VPN/proxy detection). IPs are never stored raw here — only keyed,
// guild-scoped HMAC hashes created at web-verification time.
const crypto = require("crypto");

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map();

const SNOWFLAKE_RE = /^\d{17,20}$/;

const ACTIONS = ["warn", "timeout", "kick", "ban"];
const VPN_ACTIONS = ["warn", "require_verification", "timeout", "kick", "ban"];
const UNVERIFIED_ACTIONS = ["none", "warn", "kick"];
const SENSITIVITY = ["low", "medium", "high"];
// Detection always runs on the bot host. Paid/intelligence APIs are not offered
// on the site; per-server BYOK can be added later if needed.
const PROVIDERS = ["local"];
const ENFORCEMENT_MODES = ["off", "monitor", "enforce"];
const UNKNOWN_POLICIES = ["allow", "hold", "flag"];

const DEFAULT_MESSAGES = {
	verifyDmMessage:
		"Please verify to access **{guild}**.\n\nOpen this link in a browser to finish: {link}\n\n" +
		"Verification checks your connection for known VPNs/proxies and helps detect alternate accounts. " +
		"Your IP is hashed (never stored raw) and kept until you delete it from the verification page.",
	altNotifyMessage:
		"An account sharing your network was flagged for review in **{guild}**. No action has been taken automatically.",
	vpnNotifyMessage:
		"Your connection looks like a VPN, proxy, Tor, or datacenter network on **{guild}**. Please disable it and verify again: {link}",
};

function clampInt(value, fallback, min, max) {
	const n = Number.parseInt(value, 10);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

const ENUM_FIELDS = {
	unverifiedAction: { allowed: UNVERIFIED_ACTIONS, fallback: "none" },
	altSensitivity: { allowed: SENSITIVITY, fallback: "medium" },
	altAutoAction: { allowed: ["none", ...ACTIONS], fallback: "none" },
	ipProvider: { allowed: PROVIDERS, fallback: "local" },
	vpnEnforcementMode: { allowed: ENFORCEMENT_MODES, fallback: "monitor" },
	vpnAction: { allowed: VPN_ACTIONS, fallback: "warn" },
	unknownPolicy: { allowed: UNKNOWN_POLICIES, fallback: "allow" },
};

const BOOL_FIELDS = [
	"enabled",
	"verificationEnabled",
	"verifyDmEnabled",
	"verificationRequired",
	"altDetectionEnabled",
	"subnetMatching",
	"altNotifyUser",
	"vpnDetectionEnabled",
	"vpnNotifyUser",
	"globalMatching",
];

const INT_FIELDS = {
	verifyLinkTtlMinutes: [5, 1440, 30],
	unverifiedGraceDays: [0, 365, 3],
	altMinAccounts: [2, 50, 2],
	altConfidenceMin: [0, 100, 70],
	vpnTimeoutSeconds: [1, 2419200, 3600],
	vpnMaxAttempts: [1, 20, 3],
	vpnConfidenceMin: [0, 100, 70],
	vpnRetryTtlMinutes: [5, 1440, 30],
};

const TEXT_FIELDS = {
	verifyPanelMessage: 2000,
	verifyButtonLabel: 80,
	verifyDmMessage: 2000,
	altNotifyMessage: 2000,
	vpnNotifyMessage: 2000,
};

// Text fields that are non-nullable in the database need an explicit fallback
// when the dashboard sends an empty string.
const TEXT_FALLBACKS = {
	verifyButtonLabel: "Verify",
};

const ID_FIELDS = [
	"verifyRoleId",
	"unverifiedRoleId",
	"verifyChannelId",
	"modLogChannelId",
];

// Sanitize an incoming dashboard/config payload into a Prisma-ready partial.
function buildConfigData(body = {}) {
	const data = {};

	for (const key of BOOL_FIELDS) {
		if (body[key] !== undefined) data[key] = Boolean(body[key]);
	}

	for (const [key, spec] of Object.entries(ENUM_FIELDS)) {
		if (body[key] === undefined) continue;
		const value = String(body[key]);
		data[key] = spec.allowed.includes(value) ? value : spec.fallback;
	}

	for (const [key, [min, max, fallback]] of Object.entries(INT_FIELDS)) {
		if (body[key] !== undefined) {
			data[key] = clampInt(body[key], fallback, min, max);
		}
	}

	for (const [key, max] of Object.entries(TEXT_FIELDS)) {
		if (body[key] !== undefined) {
			const value = String(body[key] || "").trim().slice(0, max);
			data[key] = value || TEXT_FALLBACKS[key] || null;
		}
	}

	for (const key of ID_FIELDS) {
		if (body[key] !== undefined) {
			const value = String(body[key] || "");
			data[key] = SNOWFLAKE_RE.test(value) ? value : null;
		}
	}

	if (body.altAutoActionDuration !== undefined) {
		if (
			body.altAutoActionDuration === null ||
			body.altAutoActionDuration === ""
		) {
			data.altAutoActionDuration = null;
		} else {
			data.altAutoActionDuration = clampInt(
				body.altAutoActionDuration,
				3600,
				1,
				2419200,
			);
		}
	}

	return data;
}

function invalidateGuild(guildId) {
	if (guildId) cache.delete(guildId);
	else cache.clear();
}

async function getConfig(prisma, guildId, { fresh = false } = {}) {
	if (!guildId) return null;
	if (!fresh) {
		const hit = cache.get(guildId);
		if (hit && Date.now() - hit.time < CACHE_TTL_MS) return hit.config;
	}
	const config = await prisma.altGuardConfig.findUnique({
		where: { guildId },
		include: { exemptions: true },
	});
	if (config) cache.set(guildId, { config, time: Date.now() });
	return config;
}

// Seed a new config from Alt Detection, which may have been enabled first.
async function legacyDefaults(prisma, guildId) {
	if (!prisma.altDetectionConfig?.findUnique) return {};
	const alt = await prisma.altDetectionConfig
		.findUnique({
			where: { guildId },
			select: { enabled: true, globalIpMatchingEnabled: true },
		})
		.catch(() => null);
	if (!alt) return {};
	return {
		altDetectionEnabled: Boolean(alt.enabled),
		globalMatching: Boolean(alt.globalIpMatchingEnabled),
	};
}

// Count VPN failures inside the retry window; stale failures start over.
function nextVpnAttempt(existing, cfg, now = new Date()) {
	const previous = Number(existing?.failedAttempts) || 0;
	if (!previous) return 1;
	const windowMs = (Number(cfg?.vpnRetryTtlMinutes) || 30) * 60 * 1000;
	const last = existing?.lastAttemptAt
		? new Date(existing.lastAttemptAt).getTime()
		: NaN;
	if (Number.isFinite(last) && new Date(now).getTime() - last > windowMs) {
		return 1;
	}
	return previous + 1;
}

async function ensureConfig(prisma, guildId) {
	const existing = await prisma.altGuardConfig.findUnique({
		where: { guildId },
		include: { exemptions: true },
	});
	if (existing) {
		cache.set(guildId, { config: existing, time: Date.now() });
		return existing;
	}
	const created = await prisma.altGuardConfig.create({
		data: { guildId, ...(await legacyDefaults(prisma, guildId)) },
		include: { exemptions: true },
	});
	cache.set(guildId, { config: created, time: Date.now() });
	return created;
}

function isExempt(cfg, userId, roleIds = []) {
	if (!cfg) return false;
	const roles = new Set(roleIds || []);
	return (cfg.exemptions || []).some((ex) => {
		if (ex.targetType === "user") return ex.targetId === userId;
		if (ex.targetType === "role") return roles.has(ex.targetId);
		return false;
	});
}

// Owner / administrators / manage-messages are always treated as privileged,
// mirroring the automod ignored-member rule.
function isPrivilegedMember(member, guild) {
	if (!member) return true;
	if (guild?.ownerId && member.id === guild.ownerId) return true;
	const perms = member.permissions;
	if (perms?.has) {
		return perms.has("Administrator") || perms.has("ManageMessages");
	}
	return false;
}

function hashSecret() {
	return (
		process.env.ALTGUARD_HASH_SECRET ||
		process.env.SESSION_SECRET ||
		"cassie-altguard-dev-secret"
	);
}

// Normalize the raw request IP so equivalent forms hash identically.
function normalizeIp(raw) {
	if (!raw || typeof raw !== "string") return "";
	let ip = raw.split(",")[0].trim();
	if (ip.startsWith("[") && ip.includes("]")) {
		ip = ip.slice(1, ip.indexOf("]"));
	}
	ip = ip.replace(/^::ffff:/i, "");
	return ip;
}

/**
 * Real visitor IP behind Cloudflare / reverse proxies.
 * Prefer CF-Connecting-IP — otherwise Express may only see Cloudflare's edge
 * and VPN checks false-positive everyone as "hosting".
 */
function getClientIp(req) {
	if (!req) return "";
	const headers = [
		"cf-connecting-ip",
		"true-client-ip",
		"x-real-ip",
	];
	for (const name of headers) {
		const raw = req.get?.(name) || req.headers?.[name];
		const ip = normalizeIp(Array.isArray(raw) ? raw[0] : raw);
		if (ip) return ip;
	}
	const xff = req.get?.("x-forwarded-for") || req.headers?.["x-forwarded-for"];
	if (xff) {
		const first = normalizeIp(String(xff).split(",")[0]);
		if (first) return first;
	}
	return normalizeIp(req.ip || req.socket?.remoteAddress || "");
}

// Guild-scoped keyed hash: hashes from different guilds are not comparable.
function hashIp(guildId, rawIp) {
	const ip = normalizeIp(rawIp);
	if (!guildId || !ip) return null;
	return crypto
		.createHmac("sha256", hashSecret())
		.update(`${guildId}:${ip}`)
		.digest("hex");
}

function hashSubnet(guildId, subnet) {
	if (!guildId || !subnet) return null;
	return crypto
		.createHmac("sha256", hashSecret())
		.update(`${guildId}:subnet:${subnet}`)
		.digest("hex");
}

// Coarse network for optional "suspicious similarity" matching.
function subnetOf(rawIp) {
	const ip = normalizeIp(rawIp);
	if (!ip) return null;
	if (ip.includes(":")) return `${ip.split(":").slice(0, 4).join(":")}::/64`;
	const parts = ip.split(".");
	if (parts.length !== 4) return null;
	return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
}

function messageFor(cfg, key, vars = {}) {
	const template = cfg?.[key] || DEFAULT_MESSAGES[key] || "";
	return String(template).replace(/\{(\w+)\}/g, (match, name) =>
		vars[name] !== undefined ? String(vars[name]) : match,
	);
}

function isSnowflake(value) {
	return SNOWFLAKE_RE.test(String(value || ""));
}

module.exports = {
	ACTIONS,
	VPN_ACTIONS,
	UNVERIFIED_ACTIONS,
	SENSITIVITY,
	PROVIDERS,
	ENFORCEMENT_MODES,
	UNKNOWN_POLICIES,
	DEFAULT_MESSAGES,
	SNOWFLAKE_RE,
	clampInt,
	buildConfigData,
	invalidateGuild,
	getConfig,
	ensureConfig,
	legacyDefaults,
	nextVpnAttempt,
	isExempt,
	isPrivilegedMember,
	normalizeIp,
	getClientIp,
	hashIp,
	hashSubnet,
	subnetOf,
	messageFor,
	isSnowflake,
};
