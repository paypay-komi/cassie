const { userMention, channelMention, roleMention, time, TimestampStyles } = require("discord.js");
const { DAY_SECONDS } = require("./constants");
const {
	formatDays,
	formatTenure,
	tenureDays,
	toDate,
} = require("./time");

const PLACEHOLDERS = [
	{ name: "user", description: "Booster mention" },
	{ name: "userMention", description: "Booster mention" },
	{ name: "username", description: "Booster username" },
	{ name: "displayName", description: "Booster display name" },
	{ name: "userId", description: "Booster user ID" },
	{ name: "avatar", description: "Booster avatar URL" },
	{ name: "server", description: "Server name" },
	{ name: "serverName", description: "Server name" },
	{ name: "serverId", description: "Server ID" },
	{ name: "boostCount", description: "Current server boost count" },
	{ name: "boostTier", description: "Current server boost tier" },
	{ name: "tenure", description: "Current continuous boost tenure" },
	{ name: "tenureDays", description: "Current tenure in whole days" },
	{ name: "streak", description: "Current tenure in whole days" },
	{ name: "longestTenure", description: "Longest recorded tenure" },
	{ name: "totalBoosts", description: "Total boost periods recorded" },
	{ name: "milestone", description: "Milestone duration" },
	{ name: "milestoneDays", description: "Milestone threshold in days" },
	{ name: "role", description: "Reward role mention" },
	{ name: "roleMention", description: "Reward role mention" },
	{ name: "roleName", description: "Reward role name" },
	{ name: "reason", description: "Reward or removal reason" },
	{ name: "graceDays", description: "Configured streak grace days" },
	{ name: "event", description: "Notification event name" },
	{ name: "grantedRoles", description: "Roles granted in this event" },
	{ name: "removedRoles", description: "Roles removed in this event" },
	{ name: "channel", description: "Notification channel mention" },
];

const PLACEHOLDER_NAMES = new Set(PLACEHOLDERS.map((item) => item.name));

function extractPlaceholders(text) {
	const matches = String(text || "").matchAll(/\{([a-zA-Z0-9_]+)\}/g);
	return [...new Set([...matches].map((match) => match[1]))];
}

function validatePlaceholders(text) {
	const unknown = extractPlaceholders(text).filter(
		(name) => !PLACEHOLDER_NAMES.has(name),
	);
	return { ok: unknown.length === 0, unknown };
}

function renderPlaceholders(text, context = {}) {
	return String(text || "").replace(/\{([a-zA-Z0-9_]+)\}/g, (full, name) => {
		if (!PLACEHOLDER_NAMES.has(name)) return full;
		const value = context[name];
		return value === undefined || value === null ? "" : String(value);
	});
}

function buildContext({
	guild,
	member,
	user,
	state,
	config,
	role,
	channel,
	reason,
	milestoneDays,
	eventType,
	now = new Date(),
	grantedRoles,
	removedRoles,
}) {
	const targetUser = user || member?.user;
	const targetMember = member;
	const userId = targetUser?.id || state?.userId || "";
	const username = targetUser?.username || "Booster";
	const displayName =
		targetMember?.displayName ||
		targetUser?.globalName ||
		targetUser?.username ||
		username;
	const currentTenureDays = tenureDays(state, now);
	const currentTenure = formatTenure(state, now);
	const longestTenureDays = Math.max(
		currentTenureDays,
		Number(state?.longestStreak) || 0,
	);
	const roleStr = role ? `${roleMention(role.id)}` : "";
	const channelStr = channel ? `${channelMention(channel.id)}` : "";
	const premiumSince = toDate(state?.currentPeriodStart);
	const milestone = milestoneDays
		? formatDays(milestoneDays)
		: formatDays(currentTenureDays);

	return {
		user: userId ? `${userMention(userId)}` : "",
		userMention: userId ? `${userMention(userId)}` : "",
		username,
		displayName,
		userId,
		avatar: targetUser?.displayAvatarURL
			? targetUser.displayAvatarURL({ size: 256 })
			: "",
		server: guild?.name || "the server",
		serverName: guild?.name || "the server",
		serverId: guild?.id || "",
		boostCount: String(guild?.premiumSubscriptionCount ?? 0),
		boostTier: String(guild?.premiumTier ?? 0),
		tenure: currentTenure,
		tenureDays: String(currentTenureDays),
		streak: String(currentTenureDays),
		longestTenure: formatDays(longestTenureDays),
		totalBoosts: String(state?.totalBoosts ?? 0),
		milestone,
		milestoneDays: String(milestoneDays ?? currentTenureDays),
		role: roleStr,
		roleMention: roleStr,
		roleName: role?.name || "",
		reason: reason || "Boost reward",
		graceDays: String(config?.streakGraceDays ?? 0),
		event: eventType || "",
		grantedRoles: Array.isArray(grantedRoles) ? grantedRoles.join(", ") : "",
		removedRoles: Array.isArray(removedRoles) ? removedRoles.join(", ") : "",
		channel: channelStr,
		premiumSince: premiumSince
			? time(premiumSince, TimestampStyles.LongDate)
			: "",
		longestTenureSeconds: String(
			Math.max(0, Number(state?.longestStreak) || 0) * DAY_SECONDS,
		),
	};
}

module.exports = {
	PLACEHOLDERS,
	PLACEHOLDER_NAMES,
	extractPlaceholders,
	validatePlaceholders,
	renderPlaceholders,
	buildContext,
};
