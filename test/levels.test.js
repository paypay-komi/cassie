const test = require("node:test");
const assert = require("node:assert/strict");
const levels = require("../lib/levels");

test("renderLevelUpMessage uses the default message when no template is set", () => {
	assert.equal(
		levels.renderLevelUpMessage(null, { id: "123" }, 7),
		"<@123> reached **level 7**!",
	);
	assert.equal(
		levels.renderLevelUpMessage("   ", { id: "123" }, 7),
		"<@123> reached **level 7**!",
	);
});

test("renderLevelUpMessage replaces user and level placeholders", () => {
	assert.equal(
		levels.renderLevelUpMessage(
			"{user} ascended to level {level}!",
			{ id: "123" },
			12,
		),
		"<@123> ascended to level 12!",
	);
});

test("renderLevelUpMessage replaces every placeholder occurrence", () => {
	assert.equal(
		levels.renderLevelUpMessage(
			"{user} -> {level} / {user} -> {level}",
			{ id: "456" },
			3,
		),
		"<@456> -> 3 / <@456> -> 3",
	);
});
