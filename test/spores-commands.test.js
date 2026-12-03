const test = require("node:test");
const assert = require("node:assert");
const { PermissionsBitField } = require("discord.js");
const spores = require("../lib/spores");
const xfixCmd = require("../commands/text/spores/xfix");
const panelCmd = require("../commands/text/spores/panel");

function fakeMessage(channelId = "C1") {
	const replies = [];
	const channel = {
		id: channelId,
		isTextBased: () => true,
		permissionsFor: () => ({ has: () => false }),
	};
	return {
		replies,
		guild: {
			id: "G1",
			members: { me: {} },
			channels: { cache: new Map([[channelId, channel], ["C2", { ...channel, id: "C2" }]]) },
		},
		channel,
		reply: async (p) => replies.push(p),
	};
}
const text = (r) => JSON.stringify(r);

test("c.spores xfix toggles the current channel and warns without Manage Messages", async () => {
	const on = new Set();
	spores.getCtx().store = {
		getXfixChannels: async () => [...on],
		toggleXfixChannel: async (_g, c) => (on.has(c) ? (on.delete(c), false) : (on.add(c), true)),
	};
	const m = fakeMessage();
	await xfixCmd.execute(m, []);
	assert.match(text(m.replies[0]), /ON/);
	assert.match(text(m.replies[0]), /Manage Messages/);
	assert.deepStrictEqual([...on], ["C1"]);

	const list = fakeMessage();
	await xfixCmd.execute(list, ["list"]);
	assert.match(text(list.replies[0]), /<#C1>/);

	const other = fakeMessage();
	await xfixCmd.execute(other, ["<#C2>"]);
	assert.deepStrictEqual([...on].sort(), ["C1", "C2"]);

	const off = fakeMessage();
	await xfixCmd.execute(off, []);
	assert.match(text(off.replies[0]), /OFF/);
});

test("c.spores panel posts the four buttons; commands declare permissions", async () => {
	const m = fakeMessage();
	await panelCmd.execute(m);
	assert.strictEqual(m.replies[0].components[0].components.length, 4);
	assert.deepStrictEqual(panelCmd.requiredUserPermissions, [PermissionsBitField.Flags.ManageGuild]);
	assert.deepStrictEqual(xfixCmd.requiredUserPermissions, [PermissionsBitField.Flags.ManageChannels]);
});

test("events have the loader shape and ignore non-spore interactions", async () => {
	const msgEv = require("../events/sporeMessages");
	const intEv = require("../events/sporeInteractions");
	assert.strictEqual(msgEv.name, "messageCreate");
	assert.strictEqual(intEv.name, "interactionCreate");
	await intEv.execute({}, { customId: "autorole_merge:x" }); // must be a no-op
	await msgEv.execute({}, { author: { bot: true }, guild: {} }); // bots ignored
});
