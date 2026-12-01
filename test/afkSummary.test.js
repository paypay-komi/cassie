const test = require("node:test");
const assert = require("node:assert/strict");
const { MessageFlags } = require("discord.js");
const {
	formatDuration,
	createAfkSummary,
	getAfkSnapshot,
	buildDetailsContainer,
} = require("../lib/afkSummary");
const afkDetails = require("../events/afkDetails");

test("formatDuration formats common durations", () => {
	assert.equal(formatDuration(45_000), "45s");
	assert.equal(formatDuration(90_000), "1m 30s");
	assert.equal(formatDuration(3_600_000), "1h 0m");
	assert.equal(formatDuration(90_000_000), "1d 1h 0m");
});

test("createAfkSummary sends a minimal welcome and stores full details", () => {
	const since = new Date(Date.now() - 90_000);
	const user = { id: "123", username: "tester", displayName: "Tester" };
	const afkData = { reason: "sleeping", mentionCount: 1 };
	const mentions = [
		{
			mentionedBy: "456",
			createdAt: new Date(),
			guildId: "789",
			channelId: "111",
			messageId: "222",
		},
	];

	const { content, components, allowedMentions, token } = createAfkSummary({
		user,
		afkData,
		mentions,
		since,
	});
	const summary = content;
	const buttonRow = JSON.stringify(components[0].toJSON());

	assert.match(summary, /Welcome back, Tester/);
	assert.match(summary, /you were away for \*\*1m 30s\*\* \(sleeping\)/);
	assert.match(buttonRow, /afk_details:/);
	assert.deepEqual(allowedMentions, { users: ["123"], parse: [] });

	const snapshot = getAfkSnapshot(token);
	assert.equal(snapshot.userId, "123");
	assert.equal(snapshot.mentions.length, 1);

	const details = JSON.stringify(buildDetailsContainer(snapshot).toJSON());
	assert.match(details, /Your AFK has been removed\./);
	assert.match(details, /Mentions \(1 total from 1 users\)/);
	assert.match(details, /discord\.com\/channels\/789\/111\/222/);
});

test("afk summary never allows @everyone/@here/role pings", () => {
	const { allowedMentions, content } = createAfkSummary({
		user: { id: "123", username: "tester", displayName: "Tester" },
		afkData: { reason: "@everyone @here raid <@&999>", mentionCount: 0 },
		mentions: [],
		since: new Date(),
	});
	assert.deepEqual(allowedMentions.parse, []);
	assert.ok(allowedMentions.users.includes("123"));
	// The reason still shows as plain text, but it cannot ping.
	assert.match(content, /@everyone/);
});

test("details button replies ephemerally in a guild", async () => {
	const since = new Date(Date.now() - 60_000);
	const { token } = createAfkSummary({
		user: { id: "123", username: "tester", displayName: "Tester" },
		afkData: { reason: "sleeping", mentionCount: 0 },
		mentions: [],
		since,
	});
	let payload;
	const interaction = {
		customId: `afk_details:${token}`,
		user: { id: "123" },
		isButton: () => true,
		inGuild: () => true,
		reply: async (data) => {
			payload = data;
		},
	};

	await afkDetails.execute({}, interaction);

	assert.equal(payload.flags & MessageFlags.IsComponentsV2, MessageFlags.IsComponentsV2);
	assert.equal(payload.flags & MessageFlags.Ephemeral, MessageFlags.Ephemeral);
	assert.ok(payload.components.length > 0);
	assert.deepEqual(payload.allowedMentions, { parse: [] });
});
