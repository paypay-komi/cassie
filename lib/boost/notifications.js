const { renderBoostMessage } = require("./renderer");
const { claimEvent, updateEvent } = require("./audit");
const { formatDays } = require("./time");
const { getLogger } = require("../logger");

const log = getLogger("Boosts");

function rewardLine(item) {
	if (item.eventType === "milestone") {
		return `**Milestone:** ${formatDays(item.milestoneDays)} \u2014 ${item.roleMention}`;
	}
	if (item.eventType === "role_grant") {
		return `**Role granted:** ${item.roleMention}`;
	}
	if (item.eventType === "role_remove") {
		return `**Role removed:** ${item.roleMention}`;
	}
	return null;
}

function rewardLines(notifications) {
	return notifications.map(rewardLine).filter(Boolean);
}

async function resolveChannel(guild, channelId) {
	if (!channelId) return null;
	const cached = guild.channels.cache.get(channelId);
	if (cached) return cached;
	return guild.channels.fetch(channelId).catch(() => null);
}

async function sendNotification({
	prisma,
	guild,
	config,
	templates,
	eventType,
	context,
	eventKey,
	source = "event",
	rewardLines: lines = [],
}) {
	if (!config.enabled || !config.notificationsEnabled) {
		return { sent: false, skipped: "disabled" };
	}
	const template = templates?.[eventType];
	if (!template || template.enabled === false) {
		return { sent: false, skipped: "template_disabled" };
	}
	if (!config.channelId) {
		return { sent: false, skipped: "no_channel" };
	}

	const channel = await resolveChannel(guild, config.channelId);
	if (!channel || !channel.isTextBased() || typeof channel.send !== "function") {
		return { sent: false, error: "Notification channel is missing or invalid" };
	}

	const claimed = await claimEvent(prisma, {
		guildId: guild.id,
		userId: context.userId || "unknown",
		eventType,
		eventKey,
		source,
		channelId: channel.id,
		data: {
			event: eventType,
			ruleId: context.ruleId || null,
			roleId: context.roleId || null,
		},
	});
	if (!claimed.claimed) {
		return { sent: false, skipped: "duplicate" };
	}

	try {
		const payload = renderBoostMessage(template, {
			...context,
			rewardLines: lines,
		});
		const message = await channel.send(payload);
		await updateEvent(prisma, claimed.log.id, {
			messageId: message.id,
			channelId: channel.id,
		});
		return { sent: true, messageId: message.id, channelId: channel.id };
	} catch (err) {
		log.warn(`Failed to send boost notification: ${err.message}`);
		await updateEvent(prisma, claimed.log.id, { error: err.message });
		return { sent: false, error: err.message };
	}
}

async function sendAdminAlert({ prisma, guild, config, eventKey, text }) {
	if (!config.adminChannelId) return { sent: false, skipped: "no_admin_channel" };
	const channel = await resolveChannel(guild, config.adminChannelId);
	if (!channel || !channel.isTextBased()) {
		return { sent: false, error: "Admin channel is missing or invalid" };
	}
	const claimed = await claimEvent(prisma, {
		guildId: guild.id,
		userId: "system",
		eventType: "error",
		eventKey,
		source: "system",
		channelId: channel.id,
	});
	if (!claimed.claimed) return { sent: false, skipped: "duplicate" };
	try {
		const message = await channel.send({
			content: text,
			allowedMentions: { parse: [] },
		});
		await updateEvent(prisma, claimed.log.id, { messageId: message.id });
		return { sent: true, messageId: message.id };
	} catch (err) {
		await updateEvent(prisma, claimed.log.id, { error: err.message });
		return { sent: false, error: err.message };
	}
}

module.exports = {
	rewardLines,
	sendNotification,
	sendAdminAlert,
};
