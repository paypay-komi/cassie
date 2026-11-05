const { DEFAULT_CONFIG, DEFAULT_TEMPLATES } = require("./defaults");
const {
	BOOST_EVENTS,
	RULE_TYPES,
	NOTIFICATION_MODES,
	STACK_POLICIES,
	RETENTION_POLICIES,
	MENTION_MODES,
	MAX_GRACE_DAYS,
	MAX_THRESHOLD_DAYS,
	MAX_TEMPLATE_BODY,
	MAX_TEMPLATE_TITLE,
	MAX_TEMPLATE_FOOTER,
	MAX_RULES,
} = require("./constants");
const { validatePlaceholders } = require("./placeholders");
const { safeUrl } = require("./renderer");
const {
	BoostError,
	BoostNotFoundError,
	BoostConflictError,
} = require("./errors");

const CONFIG_FIELDS = [
	"enabled",
	"notificationsEnabled",
	"rewardsEnabled",
	"trackingEnabled",
	"milestonesEnabled",
	"notificationMode",
	"streakGraceDays",
	"channelId",
	"adminChannelId",
	"roleId",
];

const TEMPLATE_FIELDS = [
	"enabled",
	"title",
	"body",
	"footer",
	"color",
	"thumbnailUrl",
	"imageUrl",
	"mentionMode",
	"showSeparator",
];

const RULE_FIELDS = [
	"type",
	"roleId",
	"thresholdDays",
	"stackPolicy",
	"retentionPolicy",
	"reEarn",
	"notifyGrant",
	"notifyRemove",
	"enabled",
	"priority",
	"label",
];

function isSnowflake(value) {
	return typeof value === "string" && /^\d{15,22}$/.test(value);
}

function normalizeId(value, field) {
	if (value === null || value === undefined || value === "") return null;
	if (!isSnowflake(value)) {
		throw new BoostError(`${field} must be a Discord ID or null`);
	}
	return value;
}

function assertBoolean(value, field) {
	if (typeof value !== "boolean") {
		throw new BoostError(`${field} must be true or false`);
	}
	return value;
}

function assertString(value, field, maxLength) {
	if (typeof value !== "string") {
		throw new BoostError(`${field} must be text`);
	}
	if (value.length > maxLength) {
		throw new BoostError(`${field} must be ${maxLength} characters or fewer`);
	}
	return value;
}

function normalizeText(value, field, maxLength, allowNull = false) {
	if (value === null || value === undefined) {
		if (allowNull) return null;
		return "";
	}
	const text = assertString(value, field, maxLength);
	return text;
}

function validatePlaceholderFields(fields) {
	for (const [field, value] of Object.entries(fields)) {
		if (typeof value !== "string" || !value) continue;
		const result = validatePlaceholders(value);
		if (!result.ok) {
			throw new BoostError(
				`Unknown placeholder${result.unknown.length === 1 ? "" : "s"} in ${field}: ${result.unknown.map((name) => `{${name}}`).join(", ")}`,
			);
		}
	}
}

function normalizeUrl(value, field) {
	if (value === null || value === undefined || value === "") return null;
	if (typeof value !== "string") throw new BoostError(`${field} must be a URL`);
	const url = safeUrl(value);
	if (!url) throw new BoostError(`${field} must be a valid http(s) URL`);
	return url;
}

function normalizeColor(value) {
	if (value === null || value === undefined || value === "") return null;
	const text = String(value).trim();
	if (!/^#?[0-9a-f]{6}$/i.test(text)) {
		throw new BoostError("color must be a 6-digit hex value");
	}
	return `#${text.replace("#", "").toLowerCase()}`;
}

function validateConfigPatch(patch) {
	if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
		throw new BoostError("config must be an object");
	}
	const data = {};
	for (const key of Object.keys(patch)) {
		if (!CONFIG_FIELDS.includes(key) && key !== "expectedVersion") {
			throw new BoostError(`Unknown boost setting: ${key}`);
		}
	}

	for (const key of [
		"enabled",
		"notificationsEnabled",
		"rewardsEnabled",
		"trackingEnabled",
		"milestonesEnabled",
	]) {
		if (patch[key] !== undefined) data[key] = assertBoolean(patch[key], key);
	}

	if (patch.notificationMode !== undefined) {
		if (!NOTIFICATION_MODES.includes(patch.notificationMode)) {
			throw new BoostError(
				`notificationMode must be one of: ${NOTIFICATION_MODES.join(", ")}`,
			);
		}
		data.notificationMode = patch.notificationMode;
	}

	if (patch.streakGraceDays !== undefined) {
		const days = Number(patch.streakGraceDays);
		if (
			!Number.isInteger(days) ||
			days < 0 ||
			days > MAX_GRACE_DAYS
		) {
			throw new BoostError(
				`streakGraceDays must be a whole number from 0 to ${MAX_GRACE_DAYS}`,
			);
		}
		data.streakGraceDays = days;
	}

	for (const key of ["channelId", "adminChannelId", "roleId"]) {
		if (patch[key] !== undefined) {
			data[key] = normalizeId(patch[key], key);
		}
	}

	return data;
}

function validateTemplatePatch(patch) {
	if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
		throw new BoostError("template must be an object");
	}
	const data = {};
	for (const key of Object.keys(patch)) {
		if (!TEMPLATE_FIELDS.includes(key)) {
			throw new BoostError(`Unknown template setting: ${key}`);
		}
	}

	if (patch.enabled !== undefined) {
		data.enabled = assertBoolean(patch.enabled, "enabled");
	}
	if (patch.showSeparator !== undefined) {
		data.showSeparator = assertBoolean(
			patch.showSeparator,
			"showSeparator",
		);
	}
	if (patch.title !== undefined) {
		data.title = normalizeText(
			patch.title,
			"title",
			MAX_TEMPLATE_TITLE,
			true,
		);
	}
	if (patch.body !== undefined) {
		data.body = normalizeText(patch.body, "body", MAX_TEMPLATE_BODY);
	}
	if (patch.footer !== undefined) {
		data.footer = normalizeText(
			patch.footer,
			"footer",
			MAX_TEMPLATE_FOOTER,
			true,
		);
	}
	if (patch.color !== undefined) data.color = normalizeColor(patch.color);
	if (patch.thumbnailUrl !== undefined) {
		data.thumbnailUrl = normalizeUrl(patch.thumbnailUrl, "thumbnailUrl");
	}
	if (patch.imageUrl !== undefined) {
		data.imageUrl = normalizeUrl(patch.imageUrl, "imageUrl");
	}
	if (patch.mentionMode !== undefined) {
		if (!MENTION_MODES.includes(patch.mentionMode)) {
			throw new BoostError(
				`mentionMode must be one of: ${MENTION_MODES.join(", ")}`,
			);
		}
		data.mentionMode = patch.mentionMode;
	}

	validatePlaceholderFields({
		title: data.title,
		body: data.body,
		footer: data.footer,
	});

	return data;
}

function normalizeRuleData(input, existing = null) {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		throw new BoostError("rule must be an object");
	}
	for (const key of Object.keys(input)) {
		if (!RULE_FIELDS.includes(key)) {
			throw new BoostError(`Unknown reward rule setting: ${key}`);
		}
	}

	const type = input.type ?? existing?.type;
	if (!Object.values(RULE_TYPES).includes(type)) {
		throw new BoostError(
			`type must be one of: ${Object.values(RULE_TYPES).join(", ")}`,
		);
	}
	if (existing && input.type && input.type !== existing.type) {
		throw new BoostError("A reward rule type cannot be changed");
	}
	if (existing && input.roleId && input.roleId !== existing.roleId) {
		throw new BoostError("A reward rule role cannot be changed");
	}

	const roleId =
		input.roleId !== undefined
			? normalizeId(input.roleId, "roleId")
			: existing?.roleId;
	if (!roleId) throw new BoostError("roleId is required");

	const rawThreshold =
		input.thresholdDays !== undefined
			? Number(input.thresholdDays)
			: existing?.thresholdDays ?? 0;
	if (!Number.isInteger(rawThreshold) || rawThreshold < 0) {
		throw new BoostError("thresholdDays must be a whole number");
	}
	const thresholdDays = type === RULE_TYPES.ACTIVE ? 0 : rawThreshold;
	if (
		type === RULE_TYPES.MILESTONE &&
		(thresholdDays < 1 || thresholdDays > MAX_THRESHOLD_DAYS)
	) {
		throw new BoostError(
			`Milestone thresholds must be from 1 to ${MAX_THRESHOLD_DAYS} days`,
		);
	}

	const stackPolicy =
		input.stackPolicy ?? existing?.stackPolicy ?? "stack";
	if (!STACK_POLICIES.includes(stackPolicy)) {
		throw new BoostError(
			`stackPolicy must be one of: ${STACK_POLICIES.join(", ")}`,
		);
	}

	const retentionPolicy =
		input.retentionPolicy ??
		existing?.retentionPolicy ??
		(type === RULE_TYPES.ACTIVE ? "remove" : "keep");
	if (!RETENTION_POLICIES.includes(retentionPolicy)) {
		throw new BoostError(
			`retentionPolicy must be one of: ${RETENTION_POLICIES.join(", ")}`,
		);
	}

	const data = {
		type,
		roleId,
		thresholdDays,
		stackPolicy,
		retentionPolicy,
		reEarn:
			input.reEarn !== undefined
				? assertBoolean(input.reEarn, "reEarn")
				: existing?.reEarn ?? true,
		notifyGrant:
			input.notifyGrant !== undefined
				? assertBoolean(input.notifyGrant, "notifyGrant")
				: existing?.notifyGrant ?? true,
		notifyRemove:
			input.notifyRemove !== undefined
				? assertBoolean(input.notifyRemove, "notifyRemove")
				: existing?.notifyRemove ?? true,
		enabled:
			input.enabled !== undefined
				? assertBoolean(input.enabled, "enabled")
				: existing?.enabled ?? true,
		priority:
			input.priority !== undefined
				? Number(input.priority)
				: existing?.priority ?? 0,
		label:
			input.label !== undefined
				? normalizeText(input.label, "label", 100, true)
				: existing?.label ?? null,
	};

	if (!Number.isInteger(data.priority)) {
		throw new BoostError("priority must be a whole number");
	}

	return data;
}

async function bumpConfigVersion(prisma, guildId) {
	await prisma.guildBoostConfig.update({
		where: { guildId },
		data: { version: { increment: 1 } },
	});
}

async function ensureGuildData(prisma, guildId) {
	const config = await prisma.guildBoostConfig.upsert({
		where: { guildId },
		update: {},
		create: { guildId, ...DEFAULT_CONFIG },
	});

	const existingTemplates = await prisma.guildBoostTemplate.findMany({
		where: { guildId },
	});
	const existingTypes = new Set(
		existingTemplates.map((template) => template.eventType),
	);
	for (const template of DEFAULT_TEMPLATES) {
		if (existingTypes.has(template.eventType)) continue;
		await prisma.guildBoostTemplate
			.create({
				data: { guildId, ...template },
			})
			.catch((err) => {
				if (err?.code !== "P2002") throw err;
			});
	}

	let rules = await prisma.guildBoostRewardRule.findMany({
		where: { guildId },
	});
	if (config.roleId) {
		const legacyRule = rules.find(
			(rule) =>
				rule.type === RULE_TYPES.ACTIVE &&
				rule.roleId === config.roleId,
		);
		if (!legacyRule) {
			await prisma.guildBoostRewardRule
				.create({
					data: {
						guildId,
						type: RULE_TYPES.ACTIVE,
						roleId: config.roleId,
						thresholdDays: 0,
						stackPolicy: "stack",
						retentionPolicy: "remove",
						reEarn: true,
						notifyGrant: true,
						notifyRemove: true,
						enabled: true,
						priority: 0,
						label: "Legacy booster role",
					},
				})
				.catch((err) => {
					if (err?.code !== "P2002") throw err;
				});
			rules = await prisma.guildBoostRewardRule.findMany({
				where: { guildId },
			});
		}
	}

	const templates = await prisma.guildBoostTemplate.findMany({
		where: { guildId },
	});
	return { config, templates, rules };
}

function defaultConfig(guildId) {
	return {
		guildId,
		...DEFAULT_CONFIG,
		channelId: null,
		roleId: null,
		adminChannelId: null,
		lastReconciledAt: null,
		lastReconcileError: null,
		createdAt: null,
		updatedAt: null,
	};
}

async function getConfig(prisma, guildId) {
	const config = await prisma.guildBoostConfig.findUnique({
		where: { guildId },
	});
	return config || defaultConfig(guildId);
}

async function updateConfig(prisma, guildId, patch, options = {}) {
	await ensureGuildData(prisma, guildId);
	const current = await prisma.guildBoostConfig.findUnique({
		where: { guildId },
	});
	if (!current) throw new BoostNotFoundError("Boost config not found");

	const expectedVersion = options.expectedVersion ?? patch.expectedVersion;
	if (
		expectedVersion !== undefined &&
		expectedVersion !== null &&
		Number(expectedVersion) !== current.version
	) {
		throw new BoostConflictError(
			"Boost settings changed elsewhere. Refresh and try again.",
		);
	}

	const data = validateConfigPatch(patch);
	if (data.roleId) {
		const roleId = data.roleId;
		const existing = await prisma.guildBoostRewardRule.findFirst({
			where: {
				guildId,
				type: RULE_TYPES.ACTIVE,
				roleId,
			},
		});
		if (!existing) {
			await prisma.guildBoostRewardRule.create({
				data: {
					guildId,
					type: RULE_TYPES.ACTIVE,
					roleId,
					thresholdDays: 0,
					stackPolicy: "stack",
					retentionPolicy: "remove",
					reEarn: true,
					notifyGrant: true,
					notifyRemove: true,
					enabled: true,
					priority: 0,
					label: "Legacy booster role",
				},
			});
		}
	}

	const updated = await prisma.guildBoostConfig.update({
		where: { guildId },
		data: {
			...data,
			version: { increment: 1 },
		},
	});
	return updated;
}

async function updateTemplate(prisma, guildId, eventType, patch) {
	if (!BOOST_EVENTS.includes(eventType)) {
		throw new BoostError(
			`eventType must be one of: ${BOOST_EVENTS.join(", ")}`,
		);
	}
	await ensureGuildData(prisma, guildId);
	const defaults = DEFAULT_TEMPLATES.find(
		(template) => template.eventType === eventType,
	);
	const data = validateTemplatePatch(patch);
	const updated = await prisma.guildBoostTemplate.upsert({
		where: { guildId_eventType: { guildId, eventType } },
		create: {
			guildId,
			...defaults,
			...data,
			eventType,
		},
		update: data,
	});
	await bumpConfigVersion(prisma, guildId);
	return updated;
}

async function resetTemplate(prisma, guildId, eventType) {
	if (!BOOST_EVENTS.includes(eventType)) {
		throw new BoostError(
			`eventType must be one of: ${BOOST_EVENTS.join(", ")}`,
		);
	}
	const defaults = DEFAULT_TEMPLATES.find(
		(template) => template.eventType === eventType,
	);
	await ensureGuildData(prisma, guildId);
	const template = await prisma.guildBoostTemplate.upsert({
		where: { guildId_eventType: { guildId, eventType } },
		create: { guildId, ...defaults },
		update: {
			...defaults,
			eventType,
		},
	});
	await bumpConfigVersion(prisma, guildId);
	return template;
}

async function addRule(prisma, guildId, input) {
	await ensureGuildData(prisma, guildId);
	const count = await prisma.guildBoostRewardRule.count({
		where: { guildId },
	});
	if (count >= MAX_RULES) {
		throw new BoostError(`A guild can have at most ${MAX_RULES} reward rules`);
	}
	const data = normalizeRuleData(input);
	try {
		const rule = await prisma.guildBoostRewardRule.create({
			data: { guildId, ...data },
		});
		await bumpConfigVersion(prisma, guildId);
		return rule;
	} catch (err) {
		if (err?.code === "P2002") {
			throw new BoostConflictError(
				"A rule with that role and threshold already exists",
			);
		}
		throw err;
	}
}

async function updateRule(prisma, guildId, ruleId, patch) {
	await ensureGuildData(prisma, guildId);
	const existing = await prisma.guildBoostRewardRule.findFirst({
		where: { id: ruleId, guildId },
	});
	if (!existing) throw new BoostNotFoundError("Reward rule not found");
	const data = normalizeRuleData(patch, existing);
	try {
		const rule = await prisma.guildBoostRewardRule.update({
			where: { id: ruleId },
			data,
		});
		await bumpConfigVersion(prisma, guildId);
		return rule;
	} catch (err) {
		if (err?.code === "P2002") {
			throw new BoostConflictError(
				"A rule with that role and threshold already exists",
			);
		}
		throw err;
	}
}

async function deleteRule(prisma, guildId, ruleId) {
	await ensureGuildData(prisma, guildId);
	const existing = await prisma.guildBoostRewardRule.findFirst({
		where: { id: ruleId, guildId },
	});
	if (!existing) throw new BoostNotFoundError("Reward rule not found");
	await prisma.guildBoostRewardRule.delete({ where: { id: ruleId } });
	if (existing.type === RULE_TYPES.ACTIVE) {
		await prisma.guildBoostConfig.updateMany({
			where: { guildId, roleId: existing.roleId },
			data: { roleId: null },
		});
	}
	await bumpConfigVersion(prisma, guildId);
	return existing;
}

async function resetGuildConfig(prisma, guildId, scope = "settings") {
	await ensureGuildData(prisma, guildId);
	const normalized = String(scope || "settings").toLowerCase();
	if (!["settings", "messages", "rewards", "all"].includes(normalized)) {
		throw new BoostError(
			"scope must be settings, messages, rewards, or all",
		);
	}

	if (normalized === "settings" || normalized === "all") {
		const data = { ...DEFAULT_CONFIG, version: { increment: 1 } };
		if (normalized === "all") {
			data.channelId = null;
			data.roleId = null;
			data.adminChannelId = null;
		}
		await prisma.guildBoostConfig.update({
			where: { guildId },
			data,
		});
	}

	if (normalized === "messages" || normalized === "all") {
		for (const template of DEFAULT_TEMPLATES) {
			await prisma.guildBoostTemplate.upsert({
				where: {
					guildId_eventType: {
						guildId,
						eventType: template.eventType,
					},
				},
				create: { guildId, ...template },
				update: { ...template },
			});
		}
	}

	if (normalized === "rewards" || normalized === "all") {
		await prisma.guildBoostRewardRule.deleteMany({ where: { guildId } });
		await prisma.guildBoostConfig.update({
			where: { guildId },
			data: { roleId: null },
		});
	}

	if (normalized === "messages" || normalized === "rewards") {
		await bumpConfigVersion(prisma, guildId);
	}

	return ensureGuildData(prisma, guildId);
}

function templateMap(templates) {
	return Object.fromEntries(
		templates.map((template) => [template.eventType, template]),
	);
}

module.exports = {
	CONFIG_FIELDS,
	TEMPLATE_FIELDS,
	RULE_FIELDS,
	ensureGuildData,
	getConfig,
	updateConfig,
	updateTemplate,
	resetTemplate,
	addRule,
	updateRule,
	deleteRule,
	resetGuildConfig,
	templateMap,
	defaultConfig,
	validateConfigPatch,
	validateTemplatePatch,
	normalizeRuleData,
};
