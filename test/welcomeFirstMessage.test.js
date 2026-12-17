const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../events/welcomeFirstMessage");

function messageStub(overrides = {}) {
	return {
		guild: { id: "g1" },
		guildId: "g1",
		author: { id: "u1", bot: false },
		member: {},
		react: async () => {},
		...overrides,
	};
}

test("welcomeFirstMessage returns quietly when welcomeGreeting delegate is missing", async () => {
	const client = { db: { prisma: {} } };
	await assert.doesNotReject(() =>
		handler.execute(client, messageStub()),
	);
});

test("welcomeFirstMessage uses WelcomeGreeting (not a WelcomeFirstMessage model)", async () => {
	const calls = [];
	const client = {
		db: {
			prisma: {
				welcomeGreeting: {
					findUnique: async (args) => {
						calls.push(["findUnique", args]);
						return { pending: true };
					},
					update: async (args) => {
						calls.push(["update", args]);
						return args;
					},
				},
				guildWelcomeConfig: {
					findUnique: async () => ({ reactEmoji: "👋" }),
				},
			},
		},
	};
	const reacted = [];
	await handler.execute(
		client,
		messageStub({
			react: async (emoji) => reacted.push(emoji),
		}),
	);
	assert.equal(calls[0][0], "findUnique");
	assert.deepEqual(calls[0][1].where.guildId_userId, {
		guildId: "g1",
		userId: "u1",
	});
	assert.equal(reacted[0], "👋");
});
