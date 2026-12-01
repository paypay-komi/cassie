// AI-assisted: per-channel webhook cache used by c.say to post as the invoker.
// The webhook id/token is persisted so say messages stay editable after restarts.
const { WebhookClient } = require("discord.js");

const WEBHOOK_NAME = "Cassie Say";
const cache = new Map();

function key(channel) {
	return `${channel.guildId || "dm"}:${channel.id}`;
}

async function getImpersonationWebhook(prisma, channel) {
	const cacheKey = key(channel);
	if (cache.has(cacheKey)) return cache.get(cacheKey);

	const promise = (async () => {
		const guildId = channel.guildId || "dm";
		const row = await prisma.sayWebhook
			.findUnique({
				where: {
					guildId_channelId: { guildId, channelId: channel.id },
				},
			})
			.catch(() => null);

		let webhookId;
		let webhookToken;
		if (row) {
			webhookId = row.webhookId;
			webhookToken = row.webhookToken;
		} else {
			const created = await channel.createWebhook({
				name: WEBHOOK_NAME,
				reason: "Cassie say command",
			});
			webhookId = created.id;
			webhookToken = created.token;
			await prisma.sayWebhook
				.upsert({
					where: {
						guildId_channelId: { guildId, channelId: channel.id },
					},
					create: {
						guildId,
						channelId: channel.id,
						webhookId,
						webhookToken,
					},
					update: { webhookId, webhookToken },
				})
				.catch(() => {});
		}

		return new WebhookClient({ id: webhookId, token: webhookToken });
	})();

	cache.set(cacheKey, promise);
	try {
		return await promise;
	} catch (err) {
		cache.delete(cacheKey);
		throw err;
	}
}

async function recreateImpersonationWebhook(prisma, channel) {
	const guildId = channel.guildId || "dm";
	cache.delete(key(channel));
	await prisma.sayWebhook
		.deleteMany({ where: { guildId, channelId: channel.id } })
		.catch(() => {});
	return getImpersonationWebhook(prisma, channel);
}

module.exports = {
	getImpersonationWebhook,
	recreateImpersonationWebhook,
	WEBHOOK_NAME,
};
