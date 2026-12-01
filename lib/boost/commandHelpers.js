const {
	ContainerBuilder,
	TextDisplayBuilder,
	MessageFlags,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { BoostError } = require("./errors");
const { formatDays, formatTenure, isGraceActive } = require("./time");
const { getLogger } = require("../logger");

const log = getLogger("BoostCommands");

function payload(text, color = 0x5865f2) {
	const content = String(text || "");
	const clipped =
		content.length > 3900
			? `${content.slice(0, 3900)}\n\n...truncated`
			: content;
	return {
		components: [
			new ContainerBuilder()
				.addTextDisplayComponents(
					new TextDisplayBuilder().setContent(clipped),
				)
				.setAccentColor(color),
		],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	};
}

async function reply(message, text, color) {
	return message.reply(payload(text, color));
}

function ok(message, text) {
	return reply(message, text, 0x57f287);
}

function warn(message, text) {
	return reply(message, text, 0xfee75c);
}

function fail(message, text) {
	return reply(message, text, 0xed4245);
}

function parseId(value) {
	return String(value || "")
		.replace(/[<@#!&>]/g, "")
		.trim();
}

function parseOnOff(value, fallback = null) {
	const text = String(value || "").toLowerCase();
	if (["on", "true", "yes", "enable", "enabled", "1"].includes(text)) {
		return true;
	}
	if (["off", "false", "no", "disable", "disabled", "0"].includes(text)) {
		return false;
	}
	return fallback;
}

function parseEvent(value) {
	const text = String(value || "").toLowerCase();
	if (text === "boost_start" || text === "boost" || text === "welcome") {
		return "start";
	}
	if (text === "boost_resume" || text === "return") return "resume";
	if (text === "role" || text === "grant") return "role_grant";
	if (text === "remove" || text === "removed") return "role_remove";
	if (text === "milestones") return "milestone";
	return text;
}

async function resolveChannel(guild, value) {
	const id = parseId(value);
	if (!id) return null;
	return guild.channels.cache.get(id) || guild.channels.fetch(id).catch(() => null);
}

async function resolveRole(guild, value) {
	const id = parseId(value);
	if (!id) return null;
	return guild.roles.cache.get(id) || guild.roles.fetch(id).catch(() => null);
}

async function resolveMember(guild, value) {
	const id = parseId(value);
	if (!id) return null;
	return guild.members.cache.get(id) || guild.members.fetch(id).catch(() => null);
}

function channelLabel(guild, id) {
	if (!id) return "Not set";
	const channel = guild.channels.cache.get(id);
	return channel ? `${channel}` : `Missing channel \`${id}\``;
}

function roleLabel(guild, id) {
	if (!id) return "Not set";
	const role = guild.roles.cache.get(id);
	return role ? `${role}` : `Missing role \`${id}\``;
}

function eventLabel(eventType) {
	const labels = {
		start: "Boost start",
		resume: "Boost resume",
		milestone: "Milestone",
		role_grant: "Role granted",
		role_remove: "Role removed",
	};
	return labels[eventType] || eventType;
}

function templateLine(template) {
	const state = template.enabled === false ? "off" : "on";
	return `**${eventLabel(template.eventType)}** (${template.eventType}) - ${state}, mention: ${template.mentionMode}`;
}

function ruleLine(rule, guild) {
	const type =
		rule.type === "MILESTONE"
			? `Milestone ${formatDays(rule.thresholdDays)}`
			: "Active booster";
	const flags = [
		rule.enabled ? "enabled" : "disabled",
		rule.retentionPolicy === "remove" ? "remove on end" : "keep",
		rule.stackPolicy === "replace" ? "replace lower" : "stack",
		rule.reEarn ? "re-earn" : "one-time",
	];
	return `\`${rule.id}\` - **${type}** - ${roleLabel(guild, rule.roleId)}\n-# ${flags.join(" - ")}${rule.label ? ` - ${rule.label}` : ""}`;
}

function memberStateLine(state, now = new Date()) {
	const mention = `${userMention(state.userId)}`;
	const status = state.isBoosting
		? "boosting"
		: isGraceActive(state, now)
			? `grace until <t:${Math.floor(new Date(state.graceUntil).getTime() / 1000)}:R>`
			: "inactive";
	return `${mention} - **${formatDays(state.streak)}** current, **${formatDays(state.longestStreak)}** longest, **${state.totalBoosts}** boosts - ${status}`;
}

function configSummary({ config, templates, rules, health, guild }) {
	const lines = [
		`**System:** ${config.enabled ? "enabled" : "disabled"}`,
		`**Tracking:** ${config.trackingEnabled ? "on" : "off"} - **Notifications:** ${config.notificationsEnabled ? "on" : "off"} - **Rewards:** ${config.rewardsEnabled ? "on" : "off"} - **Milestones:** ${config.milestonesEnabled ? "on" : "off"}`,
		`**Notification mode:** ${config.notificationMode}`,
		`**Grace period:** ${formatDays(config.streakGraceDays)}`,
		`**Notification channel:** ${channelLabel(guild, config.channelId)}`,
		`**Admin channel:** ${channelLabel(guild, config.adminChannelId)}`,
		`**Legacy booster role:** ${roleLabel(guild, config.roleId)}`,
		`**Templates:** ${templates.filter((t) => t.enabled !== false).length}/${templates.length} enabled`,
		`**Reward rules:** ${rules.filter((r) => r.enabled).length}/${rules.length} enabled`,
	];
	if (health) {
		lines.push(
			`**Tracked members:** ${health.tracked} - **Active boosters:** ${health.active}`,
			`**Needs reconcile:** ${health.needsReconcile} - **Failed grants:** ${health.failedGrants} - **Failed removals:** ${health.failedRemoves}`,
			`**Last reconcile:** ${config.lastReconciledAt ? `<t:${Math.floor(new Date(config.lastReconciledAt).getTime() / 1000)}:R>` : "never"}`,
		);
		if (config.lastReconcileError) {
			lines.push(`**Last reconcile error:** ${config.lastReconcileError}`);
		}
	}
	return lines.join("\n");
}

function memberDetails({ state, grants, awards, guild, member }) {
	if (!state) return "No boost state is tracked for this member.";
	const lines = [
		`## ${member ? member.displayName : state.userId}`,
		memberStateLine(state),
		`**Current tenure:** ${formatTenure(state)}`,
		`**Longest tenure:** ${formatDays(state.longestStreak)}`,
		`**Total boost periods:** ${state.totalBoosts}`,
		`**Last event:** ${state.lastEventType || "none"}${state.lastEventAt ? ` <t:${Math.floor(new Date(state.lastEventAt).getTime() / 1000)}:R>` : ""}`,
		`**Needs reconcile:** ${state.needsReconcile ? "yes" : "no"}`,
	];
	if (state.lastError) lines.push(`**Last error:** ${state.lastError}`);
	if (grants.length) {
		lines.push(
			"",
			"**Role grants:**",
			...grants.map(
				(grant) =>
					`${roleLabel(guild, grant.roleId)} - ${grant.status}${grant.lastError ? ` - ${grant.lastError}` : ""}`,
			),
		);
	}
	if (awards.length) {
		lines.push(
			"",
			"**Milestones:**",
			...awards.map(
				(award) =>
					`${formatDays(award.thresholdDays)} - ${award.status} - ${roleLabel(guild, award.roleId)}`,
			),
		);
	}
	return lines.join("\n");
}

async function handleError(message, err) {
	if (err instanceof BoostError) {
		return fail(message, `## Boost Error\n${err.message}`);
	}
	log.error("Boost command failed:", err);
	return fail(
		message,
		"## Boost Error\nSomething went wrong while updating the boost system.",
	);
}

module.exports = {
	payload,
	reply,
	ok,
	warn,
	fail,
	parseId,
	parseOnOff,
	parseEvent,
	resolveChannel,
	resolveRole,
	resolveMember,
	channelLabel,
	roleLabel,
	eventLabel,
	templateLine,
	ruleLine,
	memberStateLine,
	configSummary,
	memberDetails,
	handleError,
};


