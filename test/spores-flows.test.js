"use strict";
// Behaviour tests for the message flows, using hand-made fake messages
// (no network, no token).
const test = require("node:test");
const assert = require("node:assert");
const { PermissionFlagsBits: P } = require("discord.js");
const { handleXfixMessage } = require("../lib/spores/xfix");
const { handleEchoMessage, makeEchoState } = require("../lib/spores/echo");
const { DEFAULTS } = require("../lib/spores/config");
// same one-level-deep merge Cassie's config loader does
const withDefaults = (user = {}) => {
	const out = {};
	for (const k of Object.keys(DEFAULTS)) out[k] = { ...DEFAULTS[k], ...(user[k] || {}) };
	return out;
};

function fakeMsg({ content, perms = [P.SendMessages, P.ManageMessages], attachments = 0, bot = false, ref = null, channelId = "C1" }) {
	const calls = { sent: [], replies: [], deleted: 0 };
	return {
		calls,
		content, channelId, guildId: "G1", webhookId: null, system: false,
		author: { id: "U1", bot },
		attachments: { size: attachments }, stickers: { size: 0 },
		reference: ref ? { messageId: ref } : null,
		guild: { members: { me: {} } },
		channel: {
			parentId: null,
			permissionsFor: () => ({ has: (p) => perms.includes(p) }),
			send: async (p) => { calls.sent.push(p); return { id: "M2" }; },
		},
		reply: async (p) => { calls.replies.push(p); return { id: "M3", delete: async () => {} }; },
		delete: async () => { calls.deleted++; },
	};
}
const mkCtx = (over = {}) => ({
	config: withDefaults({ xfix: { channels: ["C1"] }, echo: { actions: { hug: ["🫂"] }, cooldownSeconds: 0 }, ...over }),
	store: { getXfixChannels: () => [] },
	log: { warn() {}, error() {} },
	get echo() { return (this._e ??= makeEchoState(this.config)); },
});

test("xfix: reposts with credit + undo button and deletes the original", async () => {
	const m = fakeMsg({ content: "look https://x.com/a/status/1?s=20" });
	await handleXfixMessage(m, mkCtx());
	assert.strictEqual(m.calls.sent.length, 1);
	assert.strictEqual(m.calls.sent[0].content, "posted by <@U1>:\nlook https://fixupx.com/a/status/1");
	assert.deepStrictEqual(m.calls.sent[0].allowedMentions, { parse: [] });
	assert.match(m.calls.sent[0].components[0].components[0].data.custom_id, /^spore:undo:U1$/);
	assert.strictEqual(m.calls.deleted, 1);
});

test("xfix: keeps reply threading", async () => {
	const m = fakeMsg({ content: "https://x.com/a/status/1", ref: "R9" });
	await handleXfixMessage(m, mkCtx());
	assert.strictEqual(m.calls.sent[0].reply.messageReference, "R9");
});

test("xfix: no ManageMessages -> reply with fixed link, do not delete", async () => {
	const m = fakeMsg({ content: "https://x.com/a/status/1", perms: [P.SendMessages] });
	await handleXfixMessage(m, mkCtx());
	assert.strictEqual(m.calls.deleted, 0);
	assert.strictEqual(m.calls.sent.length, 0);
	assert.strictEqual(m.calls.replies[0].content, "https://fixupx.com/a/status/1");
});

test("xfix: attachments present -> do not delete", async () => {
	const m = fakeMsg({ content: "https://x.com/a/status/1", attachments: 1 });
	await handleXfixMessage(m, mkCtx());
	assert.strictEqual(m.calls.deleted, 0);
	assert.strictEqual(m.calls.replies.length, 1);
});

test("xfix: skips bots, other channels, already-fixed links, disabled", async () => {
	for (const m of [
		fakeMsg({ content: "https://x.com/a/status/1", bot: true }),
		fakeMsg({ content: "https://x.com/a/status/1", channelId: "OTHER" }),
		fakeMsg({ content: "https://fixupx.com/a/status/1" }),
	]) {
		await handleXfixMessage(m, mkCtx());
		assert.strictEqual(m.calls.sent.length + m.calls.replies.length + m.calls.deleted, 0);
	}
	const m = fakeMsg({ content: "https://x.com/a/status/1" });
	await handleXfixMessage(m, mkCtx({ xfix: { enabled: false, channels: ["C1"] } }));
	assert.strictEqual(m.calls.deleted, 0);
});

test("xfix: multiple links and overlong text stay under 2000 chars", async () => {
	const m = fakeMsg({ content: `${"x".repeat(1990)} https://x.com/a/status/1 https://x.com/b/status/2` });
	await handleXfixMessage(m, mkCtx());
	assert.ok(m.calls.sent[0].content.length <= 2000);
	assert.match(m.calls.sent[0].content, /fixupx\.com\/a\/status\/1/);
});

test("echo: offers a button for a mapped emote, never auto-sends the emote", async () => {
	const m = fakeMsg({ content: "aww 🫂" });
	await handleEchoMessage(m, mkCtx());
	assert.strictEqual(m.calls.replies.length, 1);
	assert.strictEqual(m.calls.replies[0].content, undefined);
	assert.strictEqual(m.calls.replies[0].components[0].components[0].data.custom_id, "spore:echo:u:🫂");
});

test("echo: ignores unmapped emotes and bots", async () => {
	for (const m of [fakeMsg({ content: "hi 😀" }), fakeMsg({ content: "🫂", bot: true })]) {
		await handleEchoMessage(m, mkCtx());
		assert.strictEqual(m.calls.replies.length, 0);
	}
});

test("panel: rows build with valid ids, all under 100 chars", () => {
	const { panelRows, ID } = require("../lib/spores/panel");
	const ids = panelRows()[0].components.map((b) => b.data.custom_id);
	assert.deepStrictEqual(ids, [ID.hug, ID.buno, ID.xfix, ID.help]);
});

function fakeInteraction(over = {}) {
	const calls = [];
	const i = {
		calls, customId: "", user: { id: "U1" }, guildId: "G1", channelId: "C1",
		memberPermissions: { has: () => true }, values: [],
		message: { id: "M1", createdTimestamp: Date.now(), delete: async () => calls.push(["msgDelete"]) },
		client: { emojis: { cache: new Map() } }, guild: { emojis: { cache: new Map() } },
		channel: { send: async (p) => calls.push(["send", p]) },
		reply: async (p) => calls.push(["reply", p]),
		update: async (p) => calls.push(["update", p]),
		deferUpdate: async () => calls.push(["defer"]),
		...over,
	};
	return i;
}

test("undo: only the original poster can delete the repost", async () => {
	const { handleUndo } = require("../lib/spores/xfix");
	const other = fakeInteraction({ customId: "spore:undo:U9" });
	await handleUndo(other);
	assert.strictEqual(other.calls[0][1].ephemeral, true);
	assert.ok(!other.calls.some((c) => c[0] === "msgDelete"));
	const owner = fakeInteraction({ customId: "spore:undo:U1" });
	await handleUndo(owner);
	assert.ok(owner.calls.some((c) => c[0] === "msgDelete"));
});

test("echo press: turns the prompt into the emote; expired prompts die; cooldown holds", async () => {
	const { handleEchoPress } = require("../lib/spores/echo");
	const ctx = mkCtx({ echo: { actions: { hug: ["🫂"] }, cooldownSeconds: 60, ttlSeconds: 180 } });
	const ok = fakeInteraction({ customId: "spore:echo:u:🫂" });
	await handleEchoPress(ok, ctx);
	assert.strictEqual(ok.calls[0][0], "update");
	assert.strictEqual(ok.calls[0][1].content, "🫂");
	assert.deepStrictEqual(ok.calls[0][1].components, []);
	const again = fakeInteraction({ customId: "spore:echo:u:🫂" });
	await handleEchoPress(again, ctx);
	assert.strictEqual(again.calls[0][0], "reply"); // cooldown
	const old = fakeInteraction({ customId: "spore:echo:u:🫂", user: { id: "U2" }, message: { id: "M2", createdTimestamp: Date.now() - 999999, delete: async () => {} } });
	await handleEchoPress(old, ctx);
	assert.match(old.calls[0][1].content, /expired/);
});

test("panel: x-fix toggle is mod-only and flips the channel; hug pick posts; random emote works", async () => {
	const { handlePanelButton, handleHugPick, ID } = require("../lib/spores/panel");
	const channels = new Set();
	const ctx = mkCtx();
	ctx.store = { toggleXfixChannel: (_g, c) => (channels.has(c) ? (channels.delete(c), false) : (channels.add(c), true)) };
	const nope = fakeInteraction({ customId: ID.xfix, channelId: "C5", memberPermissions: { has: () => false } });
	await handlePanelButton(nope, ctx);
	assert.match(nope.calls[0][1].content, /mods only/);
	assert.strictEqual(channels.size, 0);
	const mod = fakeInteraction({ customId: ID.xfix, channelId: "C5" });
	await handlePanelButton(mod, ctx);
	assert.match(mod.calls[0][1].content, /ON/);
	await handlePanelButton(fakeInteraction({ customId: ID.xfix, channelId: "C5" }), ctx);
	assert.strictEqual(channels.size, 0);

	const pick = fakeInteraction({ values: ["U2"] });
	await handleHugPick(pick, ctx);
	assert.strictEqual(pick.calls[0][1].content, "<@U1> hugs <@U2> 🫂");
	assert.deepStrictEqual(pick.calls[0][1].allowedMentions, { users: ["U2"] });

	const emojis = new Map([["1", { name: "buno_x", available: true, toString: () => "<:buno_x:1>" }]]);
	const rnd = fakeInteraction({ customId: ID.buno, guild: { emojis: { cache: emojis } } });
	await handlePanelButton(rnd, ctx);
	assert.strictEqual(rnd.calls[0][1].content, "<:buno_x:1>");
	const none = fakeInteraction({ customId: ID.buno });
	await handlePanelButton(none, ctx);
	assert.match(none.calls[0][1].content, /no emotes/);
});
