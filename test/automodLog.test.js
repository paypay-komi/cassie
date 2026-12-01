// Regression coverage for per-filter/per-regex automod log routing.
const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveLogChannelId } = require("../lib/automodLog");

test("resolveLogChannelId falls back to the server default", () => {
	assert.equal(resolveLogChannelId({ logChannelId: "111" }, null), "111");
	assert.equal(resolveLogChannelId({ logChannelId: "111" }, {}), "111");
	assert.equal(
		resolveLogChannelId(
			{ logChannelId: "111" },
			{ logDisabled: false, logChannelId: null },
		),
		"111",
	);
});

test("resolveLogChannelId prefers a filter or regex channel", () => {
	assert.equal(
		resolveLogChannelId({ logChannelId: "111" }, { logChannelId: "222" }),
		"222",
	);
});

test("resolveLogChannelId returns null when logging is disabled", () => {
	assert.equal(
		resolveLogChannelId(
			{ logChannelId: "111" },
			{ logDisabled: true, logChannelId: "222" },
		),
		null,
	);
});

test("resolveLogChannelId returns null when no channel exists", () => {
	assert.equal(resolveLogChannelId({}, null), null);
	assert.equal(resolveLogChannelId({ logChannelId: null }, {}), null);
});
