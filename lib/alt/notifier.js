// Sends moderator-facing alt detection notifications and records delivery.
// Notification and logging are independent: a buttoned review message goes to
// the notify channel, and an optional buttonless copy goes to the log channel.
const { buildMessageBlocks } = require("../v2Reply");
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { getLogger } = require("../logger");

const log = getLogger("AltNotifier");

function resolveChannelId(config, legacyCfg = null) {
	return (
		config?.notifyChannelId ||
		config?.logChannelId ||
		legacyCfg?.modLogChannelId ||
		null
	);
}

function reviewStatus(detection, config) {
	if (detection.reviewRequired === true) {
		return "**Status:** human review required before any action.";
	}
	if (detection.reviewRequired === false) {
		return config?.autoEnforceEnabled
			? "**Status:** no review gate. An automatic enforcement rule may act on this."
			: "**Status:** no review gate, but automatic enforcement is off.";
	}
	return "**Status:** human review required unless an enforcement rule allows otherwise.";
}

function formatDetection({ detection, bannedUserId, guildName = "this server", config = null }) {
	const path = (detection.pathUserIds || [])
		.map((id) => `<@${id}>`)
		.join(" -> ");
	const types = (detection.types || []).join(", ") || "unknown";
	const lines = [
		"## Possible alternate account",
		`**Account:** <@${detection.targetUserId}> (\`${detection.targetUserId}\`)`,
		bannedUserId
			? `**Linked to banned account:** <@${bannedUserId}> (\`${bannedUserId}\`)`
			: null,
		`**Confidence:** ${detection.confidence}% (${detection.confidenceLabel}) - ${detection.hops} hop${detection.hops === 1 ? "" : "s"}`,
		`**Evidence:** ${types}`,
		path ? `**Path:** ${path}` : null,
		`**Server:** ${guildName}`,
		reviewStatus(detection, config),
	].filter(Boolean);
	return lines.join("\n");
}

function actionRow(detection) {
	return new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`altdetect:review:${detection.id}`)
			.setLabel("Review")
			.setStyle(ButtonStyle.Secondary),
		new ButtonBuilder()
			.setCustomId(`altdetect:dismiss:${detection.id}`)
			.setLabel("Dismiss")
			.setStyle(ButtonStyle.Secondary),
		new ButtonBuilder()
			.setCustomId(`altdetect:exempt:${detection.id}`)
			.setLabel("Exempt")
			.setStyle(ButtonStyle.Secondary),
		new ButtonBuilder()
			.setCustomId(`altdetect:enforce:${detection.id}`)
			.setLabel("Enforce")
			.setStyle(ButtonStyle.Danger),
	);
}

function buildPayload(text, detection, withButtons) {
	const payload = buildMessageBlocks([text], 0xfaa61a);
	if (withButtons) payload.components[0].addActionRowComponents(actionRow(detection));
	return payload;
}

async function sendToChannel(guild, channelId, payload, detection, kind) {
	const channel =
		guild.channels.cache.get(channelId) ||
		(await guild.channels.fetch(channelId).catch(() => null));
	if (!channel?.send) return null;
	const message = await channel.send(payload).catch((err) => {
		log.warn?.(`${kind} failed for ${detection.id}: ${err.message}`);
		return null;
	});
	return message || null;
}

/**
 * Send a detection alert. The notify channel gets action buttons; an optional
 * buttonless copy goes to the log channel when `logDetections` is enabled.
 */
async function notifyDetection({
	prisma,
	guild,
	detection,
	config,
	legacyCfg = null,
	bannedUserId = null,
}) {
	const text = formatDetection({
		detection,
		bannedUserId,
		guildName: guild.name,
		config,
	});
	const notifyChannelId = config?.notifyEnabled
		? resolveChannelId(config, legacyCfg)
		: null;
	const logChannelId = config?.logDetections
		? config?.logChannelId || legacyCfg?.modLogChannelId || null
		: null;

	const targets = [];
	if (notifyChannelId) {
		targets.push({ channelId: notifyChannelId, buttons: true, kind: "notification" });
	}
	if (logChannelId && logChannelId !== notifyChannelId) {
		targets.push({ channelId: logChannelId, buttons: false, kind: "log copy" });
	}
	if (!targets.length) return null;

	let primary = null;
	for (const target of targets) {
		const message = await sendToChannel(
			guild,
			target.channelId,
			buildPayload(text, detection, target.buttons),
			detection,
			target.kind,
		);
		if (!message) continue;
		if (!primary) {
			primary = { ...target, messageId: message.id };
		} else {
			await prisma.altAuditLog
				.create({
					data: {
						guildId: guild.id,
						action: "detection_logged",
						targetUserId: detection.targetUserId,
						metadata: {
							detectionId: detection.id,
							channelId: target.channelId,
							messageId: message.id,
						},
					},
				})
				.catch((err) => log.warn?.(`notification bookkeeping failed: ${err.message}`));
		}
	}
	if (!primary) return null;

	const notification = await prisma.altNotification
		.create({
			data: {
				guildId: guild.id,
				detectionId: detection.id,
				channelId: primary.channelId,
				messageId: primary.messageId,
				type: "detection",
				status: "sent",
				payload: { text },
				sentAt: new Date(),
			},
		})
		.catch((err) => {
			log.warn?.(`notification record failed: ${err.message}`);
			return null;
		});

	if (notification) {
		await prisma.altDetection
			.update({
				where: { id: detection.id },
				data: {
					notificationId: notification.id,
					status: detection.status === "pending" ? "notified" : detection.status,
				},
			})
			.catch((err) => log.warn?.(`notification bookkeeping failed: ${err.message}`));
	}

	await prisma.altAuditLog
		.create({
			data: {
				guildId: guild.id,
				action: "detection_notified",
				targetUserId: detection.targetUserId,
				metadata: { detectionId: detection.id, channelId: primary.channelId },
			},
		})
		.catch((err) => log.warn?.(`notification bookkeeping failed: ${err.message}`));

	return notification;
}

module.exports = {
	resolveChannelId,
	formatDetection,
	notifyDetection,
};