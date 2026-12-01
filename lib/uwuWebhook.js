// AI-assisted: per-channel webhook cache for uwu lock reposts.
const { WebhookClient } = require("discord.js");
const { getLogger } = require("./logger");

const log = getLogger("UwuLock");
const cache = new Map();
const WEBHOOK_NAME = "uwu lock";

function key(guildId, channelId) {
	return `${guildId}:${channelId}`;
}

async function getWebhook(prisma, channel) {
	const cacheKey = key(channel.guildId, channel.id);
	const cached = cache.get(cacheKey);
	if (cached) return cached;

	const row = await prisma.uwuLockWebhook
		.findUnique({
			where: {
				guildId_channelId: { guildId: channel.guildId, channelId: channel.id },
			},
		})
		.catch(() => null);

	let webhookId;
	let webhookToken;
	if (row) {
		webhookId = row.webhookId;
		webhookToken = row.webhookToken;
	} else {
		const created = await channel.createWebhook({ name: WEBHOOK_NAME });
		webhookId = created.id;
		webhookToken = created.token;
		await prisma.uwuLockWebhook
			.upsert({
				where: {
					guildId_channelId: { guildId: channel.guildId, channelId: channel.id },
				},
				create: {
					guildId: channel.guildId,
					channelId: channel.id,
					webhookId,
					webhookToken,
				},
				update: { webhookId, webhookToken },
			})
			.catch(() => {});
	}

	const client = new WebhookClient({ id: webhookId, token: webhookToken });
	cache.set(cacheKey, client);
	return client;
}

// Called when the stored webhook is gone (error 10015).
async function recreateWebhook(prisma, channel) {
	cache.delete(key(channel.guildId, channel.id));
	await prisma.uwuLockWebhook
		.deleteMany({ where: { guildId: channel.guildId, channelId: channel.id } })
		.catch(() => {});
	return getWebhook(prisma, channel);
}

module.exports = { getWebhook, recreateWebhook, WEBHOOK_NAME };
