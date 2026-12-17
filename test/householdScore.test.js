const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const household = require(path.join(ROOT, "lib", "householdScore.js"));

test("household packages IP + soft without treating device as household", () => {
	const out = household.scoreHousehold({
		sameIp: true,
		sameSoft: true,
		sameDevice: false,
		weights: { guildIpWeight: 90, softFpWeight: 25 },
	});
	assert.equal(out.household, true);
	assert.ok(out.weight > 0);
	assert.ok(out.weight <= 70);
	assert.deepEqual(out.parts, ["ip", "soft"]);
});

test("device match is not scored as household", () => {
	const out = household.scoreHousehold({
		sameIp: true,
		sameSoft: true,
		sameDevice: true,
	});
	assert.equal(out.household, false);
	assert.equal(out.weight, 0);
});

test("youngAccountBoost only applies when both accounts are young", () => {
	assert.equal(
		household.youngAccountBoost({
			accountAgeDaysA: 2,
			accountAgeDaysB: 3,
			baseConfidence: 60,
			thresholdDays: 7,
			boost: 8,
		}),
		68,
	);
	assert.equal(
		household.youngAccountBoost({
			accountAgeDaysA: 2,
			accountAgeDaysB: 40,
			baseConfidence: 60,
			thresholdDays: 7,
			boost: 8,
		}),
		60,
	);
});
