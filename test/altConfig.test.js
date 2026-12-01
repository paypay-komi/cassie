const test = require("node:test");
const assert = require("node:assert/strict");

const config = require("../lib/alt/config");

test("buildConfigData clamps numbers and coerces booleans", () => {
	const data = config.buildConfigData({
		enabled: "true",
		globalIpMatchingEnabled: 1,
		globalIpWeight: "999",
		minConfidence: -5,
		banTriggerDepth: -10,
		sharedServersMin: 0,
		notifyChannelId: "123456789012345678",
		logChannelId: "not-a-snowflake",
	});
	assert.equal(data.enabled, true);
	assert.equal(data.globalIpMatchingEnabled, true);
	assert.equal(data.globalIpWeight, 100);
	assert.equal(data.minConfidence, 0);
	assert.equal(data.banTriggerDepth, -1);
	assert.equal(data.sharedServersMin, 1);
	assert.equal(data.notifyChannelId, "123456789012345678");
	assert.equal(data.logChannelId, null);
});

test("buildConfigData ignores unknown fields", () => {
	const data = config.buildConfigData({ guildId: "x", nope: true });
	assert.equal(data.guildId, undefined);
	assert.equal(data.nope, undefined);
});

test("default rules cover 0-100 without gaps", () => {
	const rules = config.defaultRules("g");
	assert.equal(rules[0].minConfidence, 0);
	assert.equal(rules[rules.length - 1].maxConfidence, 100);
	for (let i = 1; i < rules.length; i++) {
		assert.equal(rules[i].minConfidence, rules[i - 1].maxConfidence + 1);
	}
	for (const rule of rules) {
		assert.equal(rule.requireReview, rule.action !== "none");
		assert.equal(rule.allowIndirect, false);
		assert.ok(rule.reason, 'rule has a default reason');
		assert.ok(rule.message, 'rule has a default message');
	}
});

test("confidence labels match the documented bands", () => {
	assert.equal(config.confidenceLabel(0), "low");
	assert.equal(config.confidenceLabel(49), "low");
	assert.equal(config.confidenceLabel(50), "medium");
	assert.equal(config.confidenceLabel(79), "medium");
	assert.equal(config.confidenceLabel(80), "high");
	assert.equal(config.confidenceLabel(100), "high");
});

test("signal switches and new traversal limits are persisted", () => {
	const data = config.buildConfigData({
		guildIpEnabled: false,
		globalIpEnabled: false,
		subnetEnabled: false,
		sharedServerEnabled: false,
		joinTimingEnabled: false,
		banPatternEnabled: false,
		allowWeakAlone: true,
		indirectMinConfidence: 65,
		maxPathHops: -1,
		retroDepth: -1,
		retroBatchSize: 25,
		maxRelationshipsPerNode: 1000,
	});
	assert.equal(data.guildIpEnabled, false);
	assert.equal(data.globalIpEnabled, false);
	assert.equal(data.subnetEnabled, false);
	assert.equal(data.sharedServerEnabled, false);
	assert.equal(data.joinTimingEnabled, false);
	assert.equal(data.banPatternEnabled, false);
	assert.equal(data.allowWeakAlone, true);
	assert.equal(data.indirectMinConfidence, 65);
	assert.equal(data.maxPathHops, -1);
	assert.equal(data.retroDepth, -1);
	assert.equal(data.retroBatchSize, 25);
	assert.equal(data.maxRelationshipsPerNode, 1000);
});

test("signalEnabled defaults to enabled unless explicitly disabled", () => {
	assert.equal(config.signalEnabled({}, "guild_ip"), true);
	assert.equal(config.signalEnabled({ guildIpEnabled: false }, "guild_ip"), false);
	assert.equal(config.signalEnabled({}, "manual"), true);
	assert.equal(config.signalEnabled({}, "unknown"), false);
});

test("getConfig fills missing rule reason and message copy", async () => {
	config.invalidate("g-default-copy");
	const prisma = {
		altDetectionConfig: {
			findUnique: async () => ({
				guildId: "g-default-copy",
				rules: [
					{
						id: "r1",
						minConfidence: 50,
						maxConfidence: 69,
						reason: null,
						message: "",
					},
				],
				exemptions: [],
			}),
		},
	};
	const cfg = await config.getConfig(prisma, "g-default-copy", { fresh: true });
	assert.ok(cfg.rules[0].reason);
	assert.ok(cfg.rules[0].message);
});
