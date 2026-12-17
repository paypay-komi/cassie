"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { parseAllowedIds, nameLooksLikeLopMedia, isAllowedChannel } = require("../lib/channels");
const { parseUnsproutId, isUnsproutId, UNSPROUT_PREFIX } = require("../lib/handler");

test("parseAllowedIds splits commas and whitespace, drops empties", () => {
	assert.deepStrictEqual(parseAllowedIds("123, 456  789,"), ["123", "456", "789"]);
	assert.deepStrictEqual(parseAllowedIds(""), []);
	assert.deepStrictEqual(parseAllowedIds(undefined), []);
});

test("nameLooksLikeLopMedia matches the media channel even with an emoji prefix", () => {
	assert.strictEqual(nameLooksLikeLopMedia("lop-media"), true);
	assert.strictEqual(nameLooksLikeLopMedia("🖼️lop-media"), true);
	assert.strictEqual(nameLooksLikeLopMedia("LOP-MEDIA"), true);
	assert.strictEqual(nameLooksLikeLopMedia("general-globdish"), false);
	assert.strictEqual(nameLooksLikeLopMedia(""), false);
});

test("isAllowedChannel: ids win, name is a fallback, threads inherit the parent", () => {
	const ids = ["MEDIA1"];
	assert.strictEqual(isAllowedChannel({ id: "MEDIA1", name: "other" }, ids), true);
	assert.strictEqual(isAllowedChannel({ id: "THREAD", name: "thread", parentId: "MEDIA1" }, ids), true);
	assert.strictEqual(
		isAllowedChannel({ id: "THREAD", name: "thread", parent: { id: "MEDIA1", name: "🖼️lop-media" } }, []),
		true,
	);
	assert.strictEqual(isAllowedChannel({ id: "X", name: "🖼️lop-media" }, []), true);
	assert.strictEqual(isAllowedChannel({ id: "X", name: "general-globdish" }, ids), false);
	assert.strictEqual(isAllowedChannel({ id: "X", name: "general-globdish" }, []), false);
	assert.strictEqual(isAllowedChannel(null, ids), false);
});

test("unsprout custom ids parse and reject junk", () => {
	const id = `${UNSPROUT_PREFIX}U1:M9`;
	assert.strictEqual(isUnsproutId(id), true);
	assert.deepStrictEqual(parseUnsproutId(id), { authorId: "U1", sourceMessageId: "M9" });
	assert.strictEqual(isUnsproutId("nope"), false);
	assert.strictEqual(parseUnsproutId("sporelink:unsprout:nocolon"), null);
	assert.ok(id.length < 100);
});
