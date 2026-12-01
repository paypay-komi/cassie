const test = require("node:test");
const assert = require("node:assert/strict");

const engine = require("../lib/alt/relationshipEngine");
const config = require("../lib/alt/config");

test("pairKey is canonical and rejects self/invalid pairs", () => {
	assert.equal(engine.pairKey("2", "1"), "1:2");
	assert.equal(engine.pairKey("1", "2"), "1:2");
	assert.equal(engine.pairKey("1", "1"), null);
	assert.equal(engine.pairKey("", "2"), null);
});

test("noisy-OR combines independent evidence without exceeding 100", () => {
	assert.equal(engine.noisyOr([]), 0);
	assert.equal(engine.noisyOr([90]), 90);
	assert.equal(engine.noisyOr([90, 70]), 97);
	assert.equal(engine.noisyOr([100, 100]), 100);
	assert.equal(engine.noisyOr([-10, 200]), 100);
});

test("path confidence is multiplicative and decays per hop", () => {
	assert.equal(engine.pathConfidence([90]), 90);
	assert.equal(engine.pathConfidence([90, 60]), 54);
	assert.equal(engine.pathConfidence([90, 60, 50]), 27);
	assert.equal(engine.pathConfidence([]), 100);
});

test("weightForType reads per-guild weights", () => {
	const cfg = {
		guildIpWeight: 88,
		globalIpWeight: 71,
		subnetWeight: 55,
		sharedServerWeight: 20,
		joinTimingWeight: 15,
		banPatternWeight: 45,
	};
	assert.equal(engine.weightForType(cfg, "guild_ip"), 88);
	assert.equal(engine.weightForType(cfg, "global_ip"), 71);
	assert.equal(engine.weightForType(cfg, "manual"), 100);
	assert.equal(engine.weightForType(cfg, "unknown"), 0);
});

test("summarize marks direct IP evidence and labels confidence", () => {
	const summary = engine.summarize([
		{ type: "global_ip", weight: 70, observedAt: "2026-01-01T00:00:00Z" },
		{ type: "shared_server", weight: 25, observedAt: "2026-01-02T00:00:00Z" },
	]);
	assert.equal(summary.hasDirectIp, true);
	assert.deepEqual(summary.types.sort(), ["global_ip", "shared_server"]);
	assert.equal(summary.confidence, 78);
	assert.equal(summary.confidenceLabel, "medium");
	assert.equal(summary.evidenceCount, 2);
});

test("ruleForConfidence selects the matching enabled band", () => {
	const rules = config.defaultRules("g");
	assert.equal(config.ruleForConfidence(rules, 10).action, "none");
	assert.equal(config.ruleForConfidence(rules, 60).action, "notify");
	assert.equal(config.ruleForConfidence(rules, 95).action, "notify");
	assert.equal(
		config.ruleForConfidence([{ ...rules[1], enabled: false }], 60),
		null,
	);
});

test("isExempt honors user/role targets and scope", () => {
	const cfg = {
		exemptions: [
			{ targetType: "user", targetId: "42", scope: "all" },
			{ targetType: "role", targetId: "99", scope: "high" },
		],
	};
	assert.equal(config.isExempt(cfg, "42", [], "high"), true);
	assert.equal(config.isExempt(cfg, "7", ["99"], "high"), true);
	assert.equal(config.isExempt(cfg, "7", ["99"], "low"), false);
	assert.equal(config.isExempt(cfg, "7", [], "all"), false);
});

test("effectiveRelationship applies per-guild weights and signal switches", () => {
	const rel = {
		types: ["guild_ip", "global_ip", "shared_server"],
		confidence: 99,
		hasDirectIp: true,
	};
	const a = engine.effectiveRelationship(
		rel,
		{
			guildIpWeight: 90,
			globalIpWeight: 70,
			sharedServerWeight: 25,
		},
		{ allowGlobalIp: true },
	);
	const b = engine.effectiveRelationship(
		rel,
		{
			guildIpWeight: 10,
			globalIpWeight: 20,
			sharedServerWeight: 40,
		},
		{ allowGlobalIp: true },
	);
	assert.notEqual(a.confidence, b.confidence);
	assert.equal(a.confidence, 98);
	assert.equal(b.confidence, 57);
	assert.equal(a.hasDirectIp, true);

	const noSubnet = engine.effectiveRelationship(
		{ types: ["guild_ip", "subnet"], confidence: 99 },
		{ guildIpWeight: 90, subnetWeight: 60, subnetEnabled: false },
		{ allowGlobalIp: true },
	);
	assert.deepEqual(noSubnet.types, ["guild_ip"]);
	assert.equal(noSubnet.confidence, 90);

	const globalOff = engine.effectiveRelationship(
		{ types: ["global_ip"], confidence: 90 },
		{ globalIpWeight: 70 },
		{ allowGlobalIp: false },
	);
assert.equal(globalOff, null);
	const sharedOnly = engine.effectiveRelationship(
		{ types: ["shared_server"], confidence: 99 },
		{ sharedServerWeight: 25 },
		{ allowGlobalIp: false },
	);
	assert.equal(sharedOnly.confidence, 25);
});

test("recordEvidence recovers from a concurrent global unique collision", async () => {
	let updated = null;
	const prisma = {
		altEvidence: {
			findFirst: async () => null,
			create: async () => {
				const err = new Error("duplicate");
				err.code = "P2002";
				throw err;
			},
			update: async (args) => {
				updated = args;
				return args;
			},
			findMany: async () => [],
		},
		altRelationship: {
			deleteMany: async () => ({ count: 0 }),
			upsert: async () => ({}),
		},
	};
// The collision path re-reads the winning row and updates it.
	let findCalls = 0;
	prisma.altEvidence.findFirst = async () => {
		findCalls++;
		return findCalls === 1 ? null : { id: "winner" };
	};
	await engine.recordEvidence(prisma, {
		userAId: "1",
		userBId: "2",
		type: "shared_server",
		weight: 25,
	});
	assert.equal(updated.where.id, "winner");
});
