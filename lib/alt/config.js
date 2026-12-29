// Per-guild configuration for the alt-detection / account-intelligence engine.
// Verification and VPN settings stay in AltGuardConfig; this module owns the
// relationship graph, evidence weights, confidence bands and enforcement rules.
const { clampInt, isSnowflake } = require("../altGuard");

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map();

const BOOLEAN_FIELDS = [
	"enabled",
	"globalIpMatchingEnabled",
	"useGlobalIpForConfidence",
	"guildIpEnabled",
	"globalIpEnabled",
	"subnetEnabled",
	"sharedServerEnabled",
	"joinTimingEnabled",
	"banPatternEnabled",
	"deviceFpEnabled",
	"browserFpEnabled",
	"softFpEnabled",
	"tlsFpEnabled",
	"asnFpEnabled",
	"behaviorFpEnabled",
	"householdEnabled",
	"invitePathEnabled",
	"accountAgeEnabled",
	"autoEnforceEnabled",
	"requireReview",
	"allowIndirectDetection",
	"allowIndirectNotification",
	"allowIndirectEnforcement",
	"allowGlobalIpAlone",
	"allowWeakAlone",
	"banChecksEnabled",
	"checkExistingMembersOnBan",
	"retrospectiveEnabled",
	"notifyEnabled",
	"logDetections",
];

const INT_FIELDS = {
	globalIpWeight: [0, 100, 70],
	guildIpWeight: [0, 100, 90],
	subnetWeight: [0, 100, 60],
	sharedServerWeight: [0, 100, 25],
	joinTimingWeight: [0, 100, 20],
	banPatternWeight: [0, 100, 40],
	deviceFpWeight: [0, 100, 75],
	browserFpWeight: [0, 100, 45],
	softFpWeight: [0, 100, 25],
	tlsFpWeight: [0, 100, 55],
	asnFpWeight: [0, 100, 35],
	behaviorFpWeight: [0, 100, 30],
	householdWeight: [0, 100, 65],
	invitePathWeight: [0, 100, 30],
	accountAgeBoost: [0, 30, 8],
	accountAgeDaysMax: [1, 90, 7],
	sharedServersMin: [1, 100, 2],
	minConfidence: [0, 100, 50],
	indirectMinConfidence: [0, 100, 50],
	banTriggerDepth: [-1, 25, -1],
	retroDepth: [-1, 25, 2],
	retroBatchSize: [1, 500, 50],
	maxAccountsPerCheck: [1, 1000, 100],
	maxAccountsPerInvestigation: [1, 1000, 25],
	maxPathHops: [-1, 25, 4],
	maxRelationshipsPerNode: [1, 5000, 500],
	cooldownMinutes: [0, 10080, 60],
};

const DEFAULTS = {
	enabled: false,
	globalIpMatchingEnabled: false,
	useGlobalIpForConfidence: true,
	guildIpEnabled: true,
	globalIpEnabled: true,
	subnetEnabled: true,
	sharedServerEnabled: true,
	joinTimingEnabled: true,
	banPatternEnabled: true,
	deviceFpEnabled: true,
	browserFpEnabled: true,
	softFpEnabled: true,
	tlsFpEnabled: true,
	asnFpEnabled: true,
	behaviorFpEnabled: true,
	householdEnabled: true,
	invitePathEnabled: true,
	accountAgeEnabled: true,
	globalIpWeight: 70,
	guildIpWeight: 90,
	subnetWeight: 60,
	sharedServerWeight: 25,
	joinTimingWeight: 20,
	banPatternWeight: 40,
	deviceFpWeight: 75,
	browserFpWeight: 45,
	softFpWeight: 25,
	tlsFpWeight: 55,
	asnFpWeight: 35,
	behaviorFpWeight: 30,
	householdWeight: 65,
	invitePathWeight: 30,
	accountAgeBoost: 8,
	accountAgeDaysMax: 7,
	sharedServersMin: 2,
	minConfidence: 50,
	indirectMinConfidence: 50,
	autoEnforceEnabled: false,
	requireReview: true,
	allowIndirectDetection: true,
	allowIndirectNotification: true,
	allowIndirectEnforcement: false,
	allowGlobalIpAlone: false,
	allowWeakAlone: false,
	banChecksEnabled: true,
	checkExistingMembersOnBan: true,
	banTriggerDepth: -1,
	retrospectiveEnabled: false,
	retroDepth: 2,
	retroBatchSize: 50,
	maxAccountsPerCheck: 100,
	maxAccountsPerInvestigation: 25,
	maxPathHops: 4,
	maxRelationshipsPerNode: 500,
	notifyEnabled: true,
	notifyChannelId: null,
	logChannelId: null,
	logDetections: true,
	cooldownMinutes: 60,
};

function toBool(value, fallback) {
	if (typeof value === "boolean") return value;
	if (value === "true" || value === 1 || value === "1") return true;
	if (value === "false" || value === 0 || value === "0") return false;
	return fallback;
}

function channelId(value) {
	if (value === null || value === undefined || value === "") return null;
	const id = String(value).trim();
	return isSnowflake(id) ? id : null;
}

/**
 * Sanitize an untrusted dashboard/API body into AltDetectionConfig columns.
 * Unknown fields are ignored; numbers are clamped to their documented ranges.
 */
function buildConfigData(body = {}) {
	const data = {};
	for (const key of BOOLEAN_FIELDS) {
		if (body[key] !== undefined) data[key] = toBool(body[key], DEFAULTS[key]);
	}
	for (const [key, [min, max, fallback]] of Object.entries(INT_FIELDS)) {
		if (body[key] !== undefined) data[key] = clampInt(body[key], fallback, min, max);
	}
	if (body.notifyChannelId !== undefined) data.notifyChannelId = channelId(body.notifyChannelId);
	if (body.logChannelId !== undefined) data.logChannelId = channelId(body.logChannelId);
	return data;
}

function defaultRuleTexts(minConfidence, maxConfidence) {
	if (Number(maxConfidence) <= 49) {
		return {
			reason: "Low-confidence relationship signal; no enforcement.",
			message:
				"No action was taken. This low-confidence link is kept for review context only.",
		};
	}
	if (Number(minConfidence) >= 90) {
		return {
			reason: "High-confidence alternate-account link ({confidence}% confidence).",
			message:
				"A high-confidence possible alternate account was detected in {guild}. A moderator will review it.",
		};
	}
	if (Number(minConfidence) >= 70) {
		return {
			reason: "Likely alternate-account link ({confidence}% confidence).",
			message:
				"A likely possible alternate account was detected in {guild}. A moderator will review it.",
		};
	}
	return {
		reason: "Possible alternate-account link ({confidence}% confidence).",
		message:
			"A possible alternate account was detected in {guild}. A moderator will review it.",
	};
}

function defaultRules(guildId) {
	return [
		{
			guildId,
			minConfidence: 0,
			maxConfidence: 49,
			action: "none",
			notify: false,
			log: false,
			requireReview: false,
			allowIndirect: false,
			...defaultRuleTexts(0, 49),
		},
		{
			guildId,
			minConfidence: 50,
			maxConfidence: 69,
			action: "notify",
			notify: true,
			log: true,
			requireReview: true,
			allowIndirect: false,
			...defaultRuleTexts(50, 69),
		},
		{
			guildId,
			minConfidence: 70,
			maxConfidence: 89,
			action: "notify",
			notify: true,
			log: true,
			requireReview: true,
			allowIndirect: false,
			...defaultRuleTexts(70, 89),
		},
		{
			guildId,
			minConfidence: 90,
			maxConfidence: 100,
			action: "notify",
			notify: true,
			log: true,
			requireReview: true,
			allowIndirect: false,
			...defaultRuleTexts(90, 100),
		},
	];
}

function invalidate(guildId) {
	if (guildId) cache.delete(guildId);
	else cache.clear();
}

function withDefaultRuleCopy(rule) {
	const copy = defaultRuleTexts(rule.minConfidence, rule.maxConfidence);
	return {
		...rule,
		reason: rule.reason || copy.reason,
		message: rule.message || copy.message,
	};
}

/**
 * Load (and lazily create) a guild's alt-detection config with rules and
 * exemptions. Results are cached briefly; mutations call invalidate().
 */
async function getConfig(prisma, guildId, { fresh = false } = {}) {
	if (!guildId) return null;
	const hit = cache.get(guildId);
	if (!fresh && hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

	const include = {
		rules: { orderBy: { minConfidence: "asc" } },
		exemptions: true,
	};

	let cfg = await prisma.altDetectionConfig.findUnique({ where: { guildId }, include });
	if (!cfg) {
		await prisma.altDetectionConfig
			.upsert({
				where: { guildId },
				update: {},
				create: { guildId, ...DEFAULTS },
			})
			.catch(() => {});
		await prisma.altEnforcementRule
			.createMany({ data: defaultRules(guildId), skipDuplicates: true })
			.catch(() => {});
		cfg = await prisma.altDetectionConfig.findUnique({ where: { guildId }, include });
	} else if (!cfg.rules?.length) {
		await prisma.altEnforcementRule
			.createMany({ data: defaultRules(guildId), skipDuplicates: true })
			.catch(() => {});
		cfg = await prisma.altDetectionConfig.findUnique({ where: { guildId }, include });
	}

	if (cfg) {
		cfg = {
			...cfg,
			rules: (cfg.rules || []).map(withDefaultRuleCopy),
		};
		cache.set(guildId, { at: Date.now(), value: cfg });
	}
	return cfg;
}

/**
 * Whether a signal is explicitly enabled for this guild. `manual` is always
 * available; unknown types are never enabled.
 */
function signalEnabled(config, type) {
	if (!config || !type) return false;
	if (type === "manual") return true;
	const map = {
		guild_ip: "guildIpEnabled",
		global_ip: "globalIpEnabled",
		subnet: "subnetEnabled",
		device_fp: "deviceFpEnabled",
		browser_fp: "browserFpEnabled",
		soft_fp: "softFpEnabled",
		tls_fp: "tlsFpEnabled",
		asn_fp: "asnFpEnabled",
		behavior_fp: "behaviorFpEnabled",
		household: "householdEnabled",
		invite_path: "invitePathEnabled",
		shared_server: "sharedServerEnabled",
		join_timing: "joinTimingEnabled",
		ban_pattern: "banPatternEnabled",
	};
	const key = map[type];
	return key ? config[key] !== false : false;
}

function confidenceLabel(score) {
	if (score >= 80) return "high";
	if (score >= 50) return "medium";
	return "low";
}

function ruleForConfidence(rules, confidence) {
	if (!Array.isArray(rules)) return null;
	return (
		rules.find(
			(r) =>
				r.enabled !== false &&
				confidence >= r.minConfidence &&
				confidence <= r.maxConfidence,
		) || null
	);
}

// A rule's own review switch wins; the guild setting is the fallback default.
function reviewRequired(config, rule) {
	if (typeof rule?.requireReview === "boolean") return rule.requireReview;
	return config?.requireReview !== false;
}

// The "confirmed" exemption scope covers certain links. It sits on top of the
// normal confidence labels, so a "high" exemption still covers these links.
function isConfirmedLink({ confidence, types } = {}) {
	return Number(confidence) >= 100 || (types || []).includes("manual");
}

function isExempt(config, userId, roleIds = [], scope = "all", link = null) {
	if (!config?.exemptions?.length) return false;
	const roles = new Set((roleIds || []).map(String));
	const want = scope || "all";
	const confirmed = Boolean(link && isConfirmedLink(link));
	return config.exemptions.some((ex) => {
		const exScope = ex.scope || "all";
		const matchesScope =
			exScope === want || (exScope === "confirmed" && confirmed);
		if (want !== "all" && exScope !== "all" && !matchesScope) return false;
		if (ex.targetType === "user") return String(ex.targetId) === String(userId);
		if (ex.targetType === "role") return roles.has(String(ex.targetId));
		return false;
	});
}

module.exports = {
	CACHE_TTL_MS,
	DEFAULTS,
	BOOLEAN_FIELDS,
	INT_FIELDS,
	toBool,
	channelId,
	buildConfigData,
	defaultRuleTexts,
	defaultRules,
	invalidate,
	getConfig,
	confidenceLabel,
	signalEnabled,
	ruleForConfidence,
	reviewRequired,
	isConfirmedLink,
	isExempt,
};
