const { PermissionsBitField, AutoModerationActionType, AutoModerationRuleEventType, AutoModerationRuleTriggerType, roleMention } = require("discord.js");

const MENTION_FILTER_TYPE = "mentions";
const MENTION_RULE_NAME = "Cassie Automod: mention restrictions";
const MAX_PROTECTED_ROLES = 10;
const MAX_EXEMPT_ROLES = 20;

function buildMentionRuleOptions(filter, cfg) {
	const protectedRoleIds = [
		...new Set((filter?.protectedRoleIds || []).filter(Boolean)),
	].slice(0, MAX_PROTECTED_ROLES);
	if (!protectedRoleIds.length) return null;

	const actions = [
		{
			type: AutoModerationActionType.BlockMessage,
			metadata: {
				customMessage:
					"That role is protected. Only allowed roles can mention it.",
			},
		},
	];

	const alertChannelId = filter?.logDisabled
		? null
		: filter?.logChannelId || cfg?.logChannelId || null;
	if (alertChannelId) {
		actions.push({
			type: AutoModerationActionType.SendAlertMessage,
			metadata: { channel: alertChannelId },
		});
	}

	return {
		name: MENTION_RULE_NAME,
		eventType: AutoModerationRuleEventType.MessageSend,
		triggerType: AutoModerationRuleTriggerType.Keyword,
		triggerMetadata: {
			regexPatterns: protectedRoleIds.map((id) => `${roleMention(id)}`),
		},
		actions,
		enabled: Boolean(filter?.enabled && cfg?.enabled),
		exemptRoles: [
			...new Set((filter?.allowedRoleIds || []).filter(Boolean)),
		].slice(0, MAX_EXEMPT_ROLES),
		reason: "Cassie automod mention restrictions",
	};
}

function assertCanManage(guild) {
	const me = guild?.members?.me;
	if (!me?.permissions?.has?.(PermissionsBitField.Flags.ManageGuild)) {
		throw new Error(
			"I need the Manage Server permission to create AutoMod rules.",
		);
	}
}

async function findManagedRule(guild) {
	const rules = await guild.autoModerationRules.fetch().catch(() => null);
	if (!rules) return null;
	return (
		rules.find((rule) => rule.name === MENTION_RULE_NAME) || null
	);
}

async function saveRuleId(prisma, guildId, ruleId) {
	await prisma.automodFilter
		.update({
			where: {
				configId_type: {
					configId: guildId,
					type: MENTION_FILTER_TYPE,
				},
			},
			data: { nativeRuleId: ruleId },
		})
		.catch(() => {});
}

async function deleteMentionRule(prisma, guild, filter) {
	if (!filter?.nativeRuleId) return false;
	assertCanManage(guild);
	await guild.autoModerationRules
		.delete(filter.nativeRuleId)
		.catch(() => {});
	await saveRuleId(prisma, guild.id, null);
	return true;
}

async function syncMentionRule(prisma, guild, filter, cfg) {
	const options = buildMentionRuleOptions(filter, cfg);
	if (!options) {
		await deleteMentionRule(prisma, guild, filter);
		return null;
	}

	assertCanManage(guild);

	let ruleId = filter?.nativeRuleId || null;
	if (!ruleId) {
		const existing = await findManagedRule(guild);
		ruleId = existing?.id || null;
	}

	let rule;
	try {
		rule = ruleId
			? await guild.autoModerationRules.edit(ruleId, options)
			: await guild.autoModerationRules.create(options);
	} catch (err) {
		if (ruleId && err?.code === 10059) {
			rule = await guild.autoModerationRules.create(options);
		} else {
			throw err;
		}
	}

	await saveRuleId(prisma, guild.id, rule.id);
	return rule;
}

// Dashboard helper: syncs the stored mention rule and reports failures as text.
async function resyncMentionRule(prisma, client, guildId) {
	if (!client?.guilds?.fetch) return null;
	try {
		const filter = await prisma.automodFilter.findUnique({
			where: { configId_type: { configId: guildId, type: MENTION_FILTER_TYPE } },
		});
		if (!filter) return null;
		const guild = await client.guilds.fetch(guildId).catch(() => null);
		if (!guild?.autoModerationRules) return null;
		const cfg = await prisma.automodConfig.findUnique({ where: { guildId } });
		await syncMentionRule(prisma, guild, filter, cfg);
		return null;
	} catch (err) {
		return `Saved, but the Discord AutoMod rule could not be updated: ${err.message}`;
	}
}

module.exports = {
	resyncMentionRule,
	MENTION_FILTER_TYPE,
	MENTION_RULE_NAME,
	MAX_PROTECTED_ROLES,
	MAX_EXEMPT_ROLES,
	buildMentionRuleOptions,
	deleteMentionRule,
	syncMentionRule,
};
