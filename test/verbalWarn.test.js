const test = require("node:test");
const assert = require("node:assert/strict");
const command = require("../commands/text/mod/verbalwarn");
const moderation = require("../lib/moderation");
const themes = require("../lib/themes");

themes.registerPack(
	{
		id: "verbal-render",
		messages: {
			verbalWarnDm: "DM {guild} | {moderator} | {reason}",
			verbalWarnChannel: "CH {target} | {reason} | {moderator} | {case}{dmNote}",
		},
	},
	{ public: true },
);

test.beforeEach(() => {
	themes.clearThemeCache();
});

function makeMessage({ target, authorId = "mod-1", themePack = null } = {}) {
	const replies = [];
	const created = [];
	const prisma = {
		moderationCase: {
			aggregate: async () => ({
				_max: { caseNumber: 0 },
			}),
			create: async (args) => {
				created.push(args);
				return { caseNumber: 1, ...args.data };
			},
		},
	};
	if (themePack) {
		prisma.guildSettings = {
			findUnique: async () => ({ themePack }),
		};
	}
	return {
		replies,
		created,
		author: { id: authorId },
		member: { id: authorId },
		guild: { id: "guild-1", name: "Test Guild" },
		mentions: { members: { first: () => target } },
		client: {
			db: {
				prisma,
			},
		},
		async reply(payload) {
			replies.push(payload);
			return payload;
		},
	};
}

test("verbalwarn requires a mentioned member", async () => {
	const message = makeMessage({ target: null });
	await command.execute(message, []);
	assert.match(JSON.stringify(message.replies[0]), /Mention a member/);
	assert.equal(message.created.length, 0);
});

test("verbalwarn rejects warning yourself", async () => {
	const message = makeMessage({
		target: { id: "mod-1", send: async () => {} },
	});
	await command.execute(message, ["<@mod-1>", "stop"]);
	assert.match(JSON.stringify(message.replies[0]), /cannot verbally warn yourself/);
	assert.equal(message.created.length, 0);
});

test("verbalwarn requires a reason", async () => {
	const message = makeMessage({
		target: { id: "user-1", send: async () => {} },
	});
	await command.execute(message, ["<@user-1>"]);
	assert.match(JSON.stringify(message.replies[0]), /Provide a reason/);
	assert.equal(message.created.length, 0);
});

test("verbalwarn DMs the member and posts a pinging warning", async () => {
	const dms = [];
	const target = {
		id: "user-1",
		send: async (payload) => {
			dms.push(payload);
		},
	};
	const message = makeMessage({ target });

	await command.execute(message, ["<@user-1>", "please", "stop", "spamming"]);

	assert.equal(dms.length, 1);
	assert.match(dms[0].content, /please stop spamming/);
	assert.match(dms[0].content, /not a formal warning/);
	assert.equal(message.created.length, 1);
	assert.equal(message.created[0].data.type, "verbal_warn");
	assert.equal(message.created[0].data.reason, "please stop spamming");
	assert.equal(message.replies[0].allowedMentions.users[0], "user-1");
	assert.match(
		JSON.stringify(message.replies[0]),
		/please stop spamming/,
	);
	assert.match(JSON.stringify(message.replies[0]), /case #1/);
});

test("verbalwarn uses the guild theme for DM and channel copy", async () => {
	const dms = [];
	const target = {
		id: "user-1",
		send: async (payload) => {
			dms.push(payload);
		},
	};
	const message = makeMessage({ target, themePack: "verbal-render" });

	await command.execute(message, ["<@user-1>", "spam"]);

	assert.equal(dms[0].content, "DM Test Guild | <@mod-1> | spam");
	assert.match(
		JSON.stringify(message.replies[0]),
		/CH <@user-1> \| spam \| <@mod-1> \| 1/,
	);
});

test("verbalwarn still posts when the DM fails", async () => {
	const target = {
		id: "user-1",
		send: async () => {
			throw new Error("DMs closed");
		},
	};
	const message = makeMessage({ target });

	await command.execute(message, ["<@user-1>", "calm down"]);

	assert.match(JSON.stringify(message.replies[0]), /couldn't DM them/);
});

test("verbal warnings use a distinct case label", () => {
	assert.equal(moderation.caseTypeLabel("verbal_warn"), "verbal warning");
	assert.equal(moderation.caseTypeLabel("warn"), "warn");
});

test("verbalWarnCount only queries verbal warnings", async () => {
	let query;
	const prisma = {
		moderationCase: {
			count: async (args) => {
				query = args;
				return 2;
			},
		},
	};
	const count = await moderation.verbalWarnCount(
		prisma,
		"guild-1",
		"user-1",
	);
	assert.equal(count, 2);
	assert.deepEqual(query.where, {
		guildId: "guild-1",
		targetId: "user-1",
		type: "verbal_warn",
	});
});
