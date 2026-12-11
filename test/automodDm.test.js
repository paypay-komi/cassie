const test = require("node:test");
const assert = require("node:assert/strict");
const automation = require("../lib/automation");
const { sendAutomodDm } = require("../lib/automodDm");

test("sendAutomodDm uses the filter template and skips disabled filters", async () => {
	const sent = [];
	const member = {
		id: "u1",
		guild: { id: "g1" },
		user: { bot: false },
		send: async (payload) => {
			sent.push(payload);
			return payload;
		},
	};

	await sendAutomodDm(member, { dmEnabled: false }, { guild: "Test" });
	assert.equal(sent.length, 0);

	await sendAutomodDm(
		member,
		{ dmEnabled: true, dmMessage: "Hello from {guild}: {action}" },
		{ guild: "Test", action: "warn" },
	);
	assert.equal(sent.length, 1);
	assert.equal(sent[0].content, "Hello from Test: warn");
	assert.deepEqual(sent[0].allowedMentions, { parse: [] });
});

test("automod sends the DM before the configured punishment", async () => {
	const order = [];
	const member = {
		id: "u1",
		guild: { id: "g1" },
		user: { bot: false },
		send: async () => {
			order.push("dm");
		},
		timeout: async () => {
			order.push("timeout");
		},
	};
	const guild = { id: "g1", name: "Test" };
	const cfg = {
		filters: [
			{
				type: "links",
				dmEnabled: true,
				dmMessage: "Automod: {reason}",
				punishmentsOverride: true,
				punishments: ["timeout"],
				punishmentDuration: 60,
			},
		],
	};
	const client = { user: { id: "bot" }, db: { prisma: null } };

	const result = await automation.applyAutomodPunishments(
		client,
		guild,
		member,
		cfg,
		"links",
		{ reason: "Automod: links", channelId: "c1" },
	);

	assert.deepEqual(result.actions, ["timeout"]);
	assert.deepEqual(order, ["dm", "timeout"]);
});
