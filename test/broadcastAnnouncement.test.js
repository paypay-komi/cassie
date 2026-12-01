// Broadcast announcements must never ping @everyone/@here/roles.
const test = require("node:test");
const assert = require("node:assert/strict");
const { broadcastAnnouncement } = require("../lib/broadcastAnnouncement");

test("broadcast channel fallback disables mentions", async () => {
	let captured;
	const channel = {
		isTextBased: () => true,
		send: async (payload) => {
			captured = payload;
			return {};
		},
	};
	const client = {
		db: {
			announcements: {
				getSubscribed: async () => [
					{ guildId: "g1", channelId: "c1", webhookId: null, webhookToken: null },
				],
			},
		},
		channels: { fetch: async () => channel },
	};
	const { sent, failed } = await broadcastAnnouncement(client, "update @everyone @here");
	assert.equal(sent, 1);
	assert.equal(failed, 0);
	assert.deepEqual(captured.allowedMentions, { parse: [] });
});

test("broadcast webhook disables mentions", async () => {
	let captured;
	const client = {
		db: {
			announcements: {
				getSubscribed: async () => [
					{ guildId: "g1", channelId: "c1", webhookId: "w", webhookToken: "t" },
				],
			},
		},
		fetchWebhook: async () => ({
			send: async (payload) => {
				captured = payload;
				return {};
			},
		}),
	};
	const { sent } = await broadcastAnnouncement(client, "hello @everyone");
	assert.equal(sent, 1);
	assert.deepEqual(captured.allowedMentions, { parse: [] });
});
