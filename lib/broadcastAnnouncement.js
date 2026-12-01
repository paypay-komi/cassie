const { getLogger } = require("./logger");

const BATCH_SIZE = 3;
const DELAY_MS = 1500;
const UNKNOWN_WEBHOOK = 10015;
const UNKNOWN_CHANNEL = 10003;

async function clearStaleChannel(client, guildId) {
	await client.db.prisma.guildAnnouncement
		.update({
			where: { guildId },
			data: {
				channelId: null,
				webhookId: null,
				webhookToken: null,
			},
		})
		.catch(() => {});
}

async function saveWebhook(client, guildId, webhookId, webhookToken) {
	await client.db.prisma.guildAnnouncement
		.update({
			where: { guildId },
			data: { webhookId, webhookToken },
		})
		.catch(() => {});
}

async function recreateWebhook(client, channel, guildId, log) {
	try {
		const webhook = await channel.createWebhook({
			name: client.user.username,
			avatar: client.user.displayAvatarURL(),
			reason: "Cassie announcement webhook recreation",
		});
		await saveWebhook(client, guildId, webhook.id, webhook.token);
		log.info(`Recreated deleted webhook for ${guildId}`);
		return webhook;
	} catch (err) {
		log.warn(
			`Could not recreate webhook for ${guildId}; using the channel instead: ${err.message}`,
		);
		return null;
	}
}

/**
 * Send a message to all subscribed guilds via webhook (with fallback to channel.send).
 *
 * @param {import('discord.js').Client} client
 * @param {string} content - The message content to broadcast
 * @returns {Promise<{sent: number, failed: number}>}
 */
async function broadcastAnnouncement(client, content) {
	const log = getLogger("Broadcast");
	const subs = await client.db.announcements.getSubscribed();
	let sent = 0;
	let failed = 0;

	for (let i = 0; i < subs.length; i += BATCH_SIZE) {
		const batch = subs.slice(i, i + BATCH_SIZE);

		await Promise.allSettled(
			batch.map(async (sub) => {
				try {
					let recreate = false;

					if (sub.webhookId && sub.webhookToken) {
						try {
							const webhook = await client.fetchWebhook(
								sub.webhookId,
								sub.webhookToken,
							);
							await webhook.send({
								content,
								allowedMentions: { parse: [] },
							});
							sent++;
							return;
						} catch (webhookErr) {
							if (webhookErr.code === UNKNOWN_WEBHOOK) {
								recreate = true;
								log.info(
									`Webhook for ${sub.guildId} was deleted; attempting to recreate it`,
								);
							} else {
								log.warn(
									`Webhook failed for ${sub.guildId}, falling back to channel.send: ${webhookErr.message}`,
								);
							}
						}
					} else if (sub.webhookId) {
						recreate = true;
					}

					let channel;
					try {
						channel = await client.channels.fetch(sub.channelId);
					} catch (err) {
						if (err.code === UNKNOWN_CHANNEL) {
							await clearStaleChannel(client, sub.guildId);
							log.warn(
								`Removed deleted announcement channel for ${sub.guildId}; the server can choose a new one`,
							);
							failed++;
							return;
						}
						throw err;
					}

					if (!channel || !channel.isTextBased()) {
						await clearStaleChannel(client, sub.guildId);
						log.warn(
							`Removed unusable announcement channel for ${sub.guildId}; the server can choose a new one`,
						);
						failed++;
						return;
					}

					if (recreate) {
						const webhook = await recreateWebhook(
							client,
							channel,
							sub.guildId,
							log,
						);
						if (webhook) {
							try {
								await webhook.send({
									content,
									allowedMentions: { parse: [] },
								});
								sent++;
								return;
							} catch (err) {
								log.warn(
									`Recreated webhook failed for ${sub.guildId}; using the channel instead: ${err.message}`,
								);
							}
						}
					}

					try {
						await channel.send({
							content,
							allowedMentions: { parse: [] },
						});
						sent++;
					} catch (err) {
						if (err.code === UNKNOWN_CHANNEL) {
							await clearStaleChannel(client, sub.guildId);
							log.warn(
								`Removed deleted announcement channel for ${sub.guildId}; the server can choose a new one`,
							);
							failed++;
							return;
						}
						throw err;
					}
				} catch (err) {
					log.error(`Broadcast failed for ${sub.guildId}: ${err.message}`);
					failed++;
				}
			}),
		);

		if (i + BATCH_SIZE < subs.length) {
			await new Promise((r) => setTimeout(r, DELAY_MS));
		}
	}

	return { sent, failed };
}

module.exports = { broadcastAnnouncement };
