// Uncensored NSFW companion command: gating + basic flow (separate storage).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const CMD_PATH = require.resolve(path.join(ROOT, "commands", "text", "ai", "nsfw.js"));

function loadCommand(prisma) {
	const oldDb = require.cache[DB_PATH];
	const oldCmd = require.cache[CMD_PATH];
	require.cache[DB_PATH] = {
		id: DB_PATH,
		filename: DB_PATH,
		loaded: true,
		exports: { prisma },
	};
	delete require.cache[CMD_PATH];
	const cmd = require(CMD_PATH);
	if (oldDb) require.cache[DB_PATH] = oldDb;
	else delete require.cache[DB_PATH];
	if (oldCmd) require.cache[CMD_PATH] = oldCmd;
	else delete require.cache[CMD_PATH];
	return cmd;
}

function mockPrisma() {
	return {
		nsfwMemory: { findUnique: async () => null, upsert: async () => ({}) },
		nsfwMessage: {
			findMany: async () => [],
			create: async () => ({}),
			count: async () => 0,
		},
	};
}

function makeMessage({ nsfw, guildNsfwLevel, parentNsfw = false }) {
	const sent = [];
	const replies = [];
	return {
		sent,
		replies,
		message: {
			author: { id: "u1" },
			guild: { id: "g1", nsfwLevel: guildNsfwLevel },
			client: { prefix: "c." },
			channel: {
				id: "c1",
				nsfw,
				parent: { nsfw: parentNsfw },
				sendTyping: async () => {},
				send: async (p) => {
					sent.push(p);
					return {};
				},
			},
			reply: async (p) => {
				replies.push(p);
				return { edit: async () => {}, delete: async () => {} };
			},
		},
	};
}

test("refuses outside an age-restricted channel", async () => {
	const cmd = loadCommand(mockPrisma());
	const { message, replies, sent } = makeMessage({ nsfw: false });
	await cmd.execute(message, ["hey"]);
	assert.equal(sent.length, 0);
	assert.match(replies[0].content, /age-restricted/i);
});

test("bot owner can use it outside an age-restricted channel", async () => {
	const origFetch = global.fetch;
	global.fetch = async () => ({ ok: true, json: async () => ({ message: { content: "hey there" } }) });
	try {
		const cmd = loadCommand(mockPrisma());
		const { message, sent } = makeMessage({ nsfw: false });
		message.client.owners = ["u1"];
		await cmd.execute(message, ["hi"]);
		assert.ok(sent.length >= 1);
		assert.equal(sent[0].content, "hey there");
	} finally {
		global.fetch = origFetch;
	}
});

test("replies when the channel is NSFW", async () => {
	const origFetch = global.fetch;
	global.fetch = async () => ({ ok: true, json: async () => ({ message: { content: "hey there" } }) });
	try {
		const cmd = loadCommand(mockPrisma());
		const { message, sent } = makeMessage({ nsfw: true });
		await cmd.execute(message, ["hi"]);
		assert.ok(sent.length >= 1);
		assert.equal(sent[0].content, "hey there");
		assert.deepEqual(sent[0].allowedMentions, { parse: [] });
	} finally {
		global.fetch = origFetch;
	}
});

test("allows when the whole server is marked age-restricted", async () => {
	const origFetch = global.fetch;
	global.fetch = async () => ({ ok: true, json: async () => ({ message: { content: "hey there" } }) });
	try {
		const cmd = loadCommand(mockPrisma());
		const { message, sent } = makeMessage({ nsfw: false, guildNsfwLevel: 3 });
		await cmd.execute(message, ["hi"]);
		assert.ok(sent.length >= 1);
		assert.equal(sent[0].content, "hey there");
	} finally {
		global.fetch = origFetch;
	}
});

test("allows when the parent category is NSFW", async () => {
	const origFetch = global.fetch;
	global.fetch = async () => ({ ok: true, json: async () => ({ message: { content: "hey there" } }) });
	try {
		const cmd = loadCommand(mockPrisma());
		const { message, sent } = makeMessage({ nsfw: false, parentNsfw: true });
		await cmd.execute(message, ["hi"]);
		assert.ok(sent.length >= 1);
		assert.equal(sent[0].content, "hey there");
	} finally {
		global.fetch = origFetch;
	}
});

test("usage message when no input", async () => {
	const cmd = loadCommand(mockPrisma());
	const { message, replies } = makeMessage({ nsfw: true });
	await cmd.execute(message, []);
	assert.match(replies[0].content, /Usage/i);
});
