"use strict";
const test = require("node:test");
const assert = require("node:assert");
const e = require("../lib/spores/emotes");

const idx = e.buildTriggerIndex({
	hug: ["🫂", "buno_hamster_hug", "123456789012345678"],
	pat: ["buno_pat"],
});

test("finds unicode and custom emotes, by name or id", () => {
	assert.strictEqual(e.findEmote("aww 🫂", idx).action, "hug");
	assert.strictEqual(e.findEmote("<:buno_hamster_hug:111111111111111111>", idx).action, "hug");
	assert.strictEqual(e.findEmote("<a:whatever:123456789012345678>", idx).action, "hug");
	assert.strictEqual(e.findEmote("<:BUNO_PAT:222222222222222222>", idx).action, "pat");
	assert.strictEqual(e.findEmote("<:other:333333333333333333>", idx), null);
	assert.strictEqual(e.findEmote("plain text", idx), null);
});

test("first emote in the text wins", () => {
	const r = e.findEmote("<:buno_pat:222222222222222222> then 🫂", idx);
	assert.strictEqual(r.action, "pat");
});

test("encode / decode round trip stays inside the 100 char custom_id budget", () => {
	for (const m of [
		{ kind: "unicode", unicode: "🫂" },
		{ kind: "custom", name: "n".repeat(32), id: "1".repeat(19), animated: true },
	]) {
		const s = e.encodeEmote(m);
		assert.ok(`spore:echo:${s}`.length <= 100);
		assert.deepStrictEqual(e.decodeEmote(s), m);
	}
	assert.strictEqual(e.decodeEmote("garbage"), null);
	assert.strictEqual(e.emoteText({ kind: "custom", name: "x_y", id: "123456789012345678", animated: true }), "<a:x_y:123456789012345678>");
});
