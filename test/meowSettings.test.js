const test = require("node:test");
const assert = require("node:assert/strict");
const {
	parseServerMode,
	parseUserEnabled,
	resolveMeowEnabled,
	shouldPromptForMeow,
} = require("../lib/meowSettings");

test("parseUserEnabled accepts common on/off values", () => {
	for (const value of ["on", "true", "yes", "enable", "enabled", "ON"]) {
		assert.equal(parseUserEnabled(value), true);
	}
	for (const value of ["off", "false", "no", "disable", "disabled", "OFF"]) {
		assert.equal(parseUserEnabled(value), false);
	}
	assert.equal(parseUserEnabled("maybe"), null);
});

test("parseServerMode maps aliases to canonical modes", () => {
	assert.equal(parseServerMode("on"), "on");
	assert.equal(parseServerMode("off"), "off");
	for (const value of [
		"user",
		"allow",
		"allowed",
		"choice",
		"auto",
		"default",
		"default on",
		"default-on",
	]) {
		assert.equal(parseServerMode(value), "default_on");
	}
	for (const value of [
		"default off",
		"default-off",
		"default_off",
		"off by default",
		"opt_in",
	]) {
		assert.equal(parseServerMode(value), "default_off");
	}
	assert.equal(parseServerMode("invalid"), null);
});

test("server mode overrides user preference unless using a default mode", () => {
	assert.equal(resolveMeowEnabled("on", false), true);
	assert.equal(resolveMeowEnabled("off", true), false);
	assert.equal(resolveMeowEnabled("default_on", true), true);
	assert.equal(resolveMeowEnabled("default_on", false), false);
	assert.equal(resolveMeowEnabled("default_on", null), true);
	assert.equal(resolveMeowEnabled("default_off", true), true);
	assert.equal(resolveMeowEnabled("default_off", false), false);
	assert.equal(resolveMeowEnabled("default_off", null), false);
	assert.equal(resolveMeowEnabled("user", true), true);
	assert.equal(resolveMeowEnabled(undefined, true), true);
	assert.equal(resolveMeowEnabled(undefined, false), false);
});

test("first meow prompt only runs for default server modes", () => {
	assert.equal(
		shouldPromptForMeow({
			serverMode: "default_on",
			hasUserPreference: false,
		}),
		true,
	);
	assert.equal(
		shouldPromptForMeow({
			serverMode: "default_off",
			hasUserPreference: false,
		}),
		true,
	);
	assert.equal(
		shouldPromptForMeow({
			serverMode: "default_on",
			hasUserPreference: true,
		}),
		false,
	);
	assert.equal(
		shouldPromptForMeow({ serverMode: "on", hasUserPreference: false }),
		false,
	);
	assert.equal(
		shouldPromptForMeow({ serverMode: "off", hasUserPreference: false }),
		false,
	);
});
