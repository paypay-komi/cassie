const test = require("node:test");
const assert = require("node:assert/strict");
const { isTestEntitlement } = require("../events/entitlementShoutout");

test("real one-time purchases are not treated as test entitlements", () => {
	assert.equal(
		isTestEntitlement({ type: 1, startsTimestamp: null }),
		false,
	);
});

test("test mode purchases are detected by entitlement type", () => {
	assert.equal(isTestEntitlement({ type: 4 }), true);
});