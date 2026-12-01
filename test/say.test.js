// c.say in direct messages.
const test = require("node:test");
const assert = require("node:assert/strict");
const { ChannelType } = require("discord.js");

const say = require("../commands/text/say");

test("say is user-installable", () => {
	assert.notEqual(say.dmUse, false);
});

test("say posts plainly as Cassie in DMs", async () => {
	const sent = [];
	let deleted = 0;

	const message = {
		author: {
			id: "1",
			username: "tester",
			displayAvatarURL: () => "https://example.com/a.png",
		},
		member: null,
		channel: {
			type: ChannelType.DM,
			guildId: null,
			send: async (options) => sent.push(options),
		},
		client: { db: { prisma: {} } },
		delete: async () => {
			deleted++;
		},
		reply: async () => {},
	};

	await say.execute(message, ["hello", "there"]);

	assert.equal(sent.length, 1);
	assert.equal(sent[0].content, "hello there");
	assert.equal(sent[0].components, undefined);
	assert.equal(deleted, 1);
});
