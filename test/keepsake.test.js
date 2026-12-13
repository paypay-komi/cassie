const test = require("node:test");
const assert = require("node:assert/strict");
const { parseMessageRef, excerpt, cleanNote } = require("../lib/keepsake");

test("keepsake links only match discord message urls", () => {
	const ref = parseMessageRef("https://discord.com/channels/111111111111111111/222222222222222222/333333333333333333");
	assert.deepEqual(ref, {
		guildId: "111111111111111111",
		channelId: "222222222222222222",
		messageId: "333333333333333333",
	});
	assert.equal(parseMessageRef("not a link"), null);
});

test("keepsake notes strip mass mentions and clamp length", () => {
	assert.equal(excerpt(""), "(no text)");
	assert.equal(cleanNote("hello @everyone"), "hello @\u200beveryone");
	assert.equal(cleanNote("x".repeat(500)).length, 200);
});
