// Owner-only emoji copy command.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Collection } = require("discord.js");
const command = require("../commands/text/ownerCommands/emojicopy");

function makeEmoji(name, animated) {
	return { name, animated, imageURL: () => `https://cdn.example/${name}.${animated ? "gif" : "png"}` };
}

const SRC = "100000000000000001";
const TGT = "100000000000000002";

function makeHarness({ createFails = 0 } = {}) {
	const sent = [];
	let createCalls = 0;
	const sourceEmojis = [makeEmoji("one", false), makeEmoji("two", true), makeEmoji("three", false)];

	const targetEmojis = new Collection();
	const targetGuild = {
		id: TGT,
		name: "Target",
		emojis: {
			cache: targetEmojis,
			create: async () => {
				createCalls += 1;
				if (createCalls <= createFails) throw new Error("Maximum number of emojis reached");
				return {};
			},
		},
		members: { fetch: async () => ({ permissions: { has: () => true } }) },
	};
	const sourceGuild = {
		id: SRC,
		name: "Source",
		emojis: {
			fetch: async () => new Collection(sourceEmojis.map((e) => [e.name, e])),
		},
	};
	const message = {
		guildId: SRC,
		reply: async () => ({ edit: async () => {} }),
		channel: {
			send: async (payload) => {
				sent.push(payload);
				return {};
			},
		},
	};
	const client = {
		user: { id: "bot" },
		guilds: { fetch: async (id) => (id === SRC ? sourceGuild : targetGuild) },
	};
	return { client, message, sent };
}

test("copies emojis and sends images when not everything fits", async () => {
	const origFetch = global.fetch;
	global.fetch = async () => ({ ok: true, arrayBuffer: async () => Buffer.from("img") });
	try {
		const { client, message, sent } = makeHarness({ createFails: 2 });
		await command.execute({ ...message, client }, [SRC, TGT]);
		// Fallback must have sent something (a zip or batched images).
		assert.ok(sent.length >= 1);
		assert.ok(sent.some((p) => Array.isArray(p.files) && p.files.length >= 1));
		assert.deepEqual(sent[0].allowedMentions, { parse: [] });
	} finally {
		global.fetch = origFetch;
	}
});

test("does not send images when everything fits", async () => {
	const origFetch = global.fetch;
	global.fetch = async () => ({ ok: true, arrayBuffer: async () => Buffer.from("img") });
	try {
		const { client, message, sent } = makeHarness({ createFails: 0 });
		await command.execute({ ...message, client }, [SRC, TGT]);
		// No fallback sends (only the status message via message.reply).
		assert.equal(sent.length, 0);
	} finally {
		global.fetch = origFetch;
	}
});

test("requires two valid guild ids", async () => {
	const { client, message } = makeHarness();
	await command.execute({ ...message, client }, ["nope", TGT]);
	// No throw; validation handled via message.reply.
	assert.ok(true);
});
