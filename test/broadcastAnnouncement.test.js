const test = require("node:test");
const assert = require("node:assert/strict");
const { broadcastAnnouncement } = require("../lib/broadcastAnnouncement");

test("broadcast recreates deleted webhooks and clears stale channels", async () => {
	const sends = [];
	const updates = [];
	const subs = [
		{
			guildId: "g1",
			channelId: "c1",
			webhookId: "w1",
			webhookToken: "t1",
		},
		{
			guildId: "g2",
			channelId: "c2",
			webhookId: "w2",
			webhookToken: "t2",
		},
		{
			guildId: "g3",
			channelId: "c3",
			webhookId: "w3",
			webhookToken: "t3",
		},
	];

	const unknownWebhook = () =>
		Object.assign(new Error("Unknown Webhook"), { code: 10015 });
	const unknownChannel = () =>
		Object.assign(new Error("Unknown Channel"), { code: 10003 });

	const client = {
		db: {
			announcements: {
				getSubscribed: async () => subs,
			},
			prisma: {
				guildAnnouncement: {
					update: async ({ where, data }) => {
						updates.push({ guildId: where.guildId, data });
						return { guildId: where.guildId, ...data };
					},
				},
			},
		},
		user: {
			username: "Cassie",
			displayAvatarURL: () => "https://example.com/avatar.png",
		},
		fetchWebhook: async (id) => {
			if (id === "w2" || id === "w3") throw unknownWebhook();
			return {
				send: async ({ content }) => {
					sends.push({ webhookId: id, content });
				},
			};
		},
		channels: {
			fetch: async (id) => {
				if (id === "c3") throw unknownChannel();
				return {
					isTextBased: () => true,
					send: async ({ content }) => {
						sends.push({ channelId: id, content });
					},
					createWebhook: async () => ({
						id: "new-w2",
						token: "new-t2",
						send: async ({ content }) => {
							sends.push({ webhookId: "new-w2", content });
						},
					}),
				};
			},
		},
	};

	const result = await broadcastAnnouncement(client, "test announcement");

	assert.deepEqual(result, { sent: 2, failed: 1 });
	sends.sort((a, b) =>
		(a.webhookId || a.channelId).localeCompare(b.webhookId || b.channelId),
	);
	updates.sort((a, b) => a.guildId.localeCompare(b.guildId));
	assert.deepEqual(sends, [
		{ webhookId: "new-w2", content: "test announcement" },
		{ webhookId: "w1", content: "test announcement" },
	]);
	assert.deepEqual(updates, [
		{
			guildId: "g2",
			data: { webhookId: "new-w2", webhookToken: "new-t2" },
		},
		{
			guildId: "g3",
			data: {
				channelId: null,
				webhookId: null,
				webhookToken: null,
			},
		},
	]);
});
