// c.say in direct messages.
const test = require("node:test");
const assert = require("node:assert/strict");
const {
	ApplicationCommandOptionType,
	ChannelType,
	Collection,
} = require("discord.js");
const { buildFakeMessage, extractArgs } = require("../lib/slashAdapter");

const say = require("../commands/text/say");

test("say is user-installable", () => {
	assert.notEqual(say.dmUse, false);
});

function dmMessage(sent, attachments = new Collection()) {
	return {
		author: {
			id: "1",
			username: "tester",
			displayAvatarURL: () => "https://example.com/a.png",
		},
		member: null,
		attachments,
		channel: {
			type: ChannelType.DM,
			guildId: null,
			send: async (options) => sent.push(options),
		},
		client: { db: { prisma: {} } },
		delete: async () => {},
		reply: async () => {},
	};
}

test("say exposes an attachment slash option", () => {
	const attachment = say.args
		.toSlashOptions()
		.find((option) => option.name === "attachment");

	assert.equal(attachment.type, ApplicationCommandOptionType.Attachment);
	assert.equal(attachment.required, false);
});

test("say posts plainly as Cassie in DMs", async () => {
	const sent = [];

	await say.execute(dmMessage(sent), ["hello", "there"]);

	assert.equal(sent.length, 1);
	assert.equal(sent[0].content, "hello there");
	assert.equal(sent[0].components, undefined);
	assert.equal(sent[0].files, undefined);
});

test("say forwards attachments in DMs", async () => {
	const sent = [];
	const attachments = new Collection([
		["a1", { id: "a1", url: "https://example.com/file.png" }],
	]);

	await say.execute(dmMessage(sent, attachments), []);

	assert.equal(sent.length, 1);
	assert.equal(sent[0].content, undefined);
	assert.deepEqual(sent[0].files, ["https://example.com/file.png"]);
});

test("slash say maps attachment options onto fake message attachments", async () => {
	const attachment = {
		id: "a1",
		name: "file.png",
		url: "https://example.com/file.png",
	};
	const interaction = {
		user: { id: "1" },
		member: null,
		guild: null,
		guildId: null,
		channelId: "c1",
		client: {
			users: { cache: new Collection() },
			channels: { cache: new Collection() },
		},
		id: "i1",
		createdTimestamp: Date.now(),
		applicationId: "app",
		inGuild: () => false,
		fetchReply: async () => null,
		channel: { send: async () => {} },
		followUp: async () => {},
		editReply: async () => {},
		options: {
			data: [{ name: "attachment", type: 11, value: "a1" }],
			getString: () => null,
			getAttachment: (name) => (name === "attachment" ? attachment : null),
		},
	};

	const fake = await buildFakeMessage(interaction);
	const args = extractArgs(interaction, say);

	assert.equal(fake.attachments.size, 1);
	assert.equal(fake.attachments.get("a1"), attachment);
	assert.deepEqual(args, []);
});
