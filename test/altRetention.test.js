const test = require("node:test");
const assert = require("node:assert/strict");

const retention = require("../lib/alt/retention");

test("runRetention uses the shortest global retention and clears resolved rows", async () => {
	const calls = { detections: [] };
	const prisma = {
		altDetectionConfig: {
			findMany: async () => [
				{ guildId: "g1", globalHashRetentionDays: 10, detectionRetentionDays: 30 },
				{ guildId: "g2", globalHashRetentionDays: 90, detectionRetentionDays: 5 },
			],
		},
		altEvidence: {
			findMany: async (args) =>
				args.distinct ? [{ pairKey: "a:b" }] : [],
			deleteMany: async () => ({ count: 2 }),
		},
		globalIpAssociation: { deleteMany: async () => ({ count: 1 }) },
		altObservation: { deleteMany: async () => ({ count: 3 }) },
		altAccount: { deleteMany: async () => ({ count: 4 }) },
		altNotification: { deleteMany: async () => ({ count: 5 }) },
		altAuditLog: { deleteMany: async () => ({ count: 6 }) },
		altBan: { deleteMany: async () => ({ count: 7 }) },
		altJob: { deleteMany: async () => ({ count: 8 }) },
		altDetection: {
			deleteMany: async (args) => {
				calls.detections.push(args);
				return { count: 1 };
			},
		},
		altRelationship: {
			deleteMany: async () => ({ count: 0 }),
			upsert: async () => ({}),
		},
	};

	const result = await retention.runRetention(prisma, new Date("2026-01-01T00:00:00Z"));
	assert.equal(result.globalDays, 10);
	assert.equal(result.globalHashes, 1);
	assert.equal(result.evidence, 2);
	assert.equal(result.observations, 3);
	assert.equal(result.accounts, 4);
	assert.equal(result.notifications, 5);
	assert.equal(result.audit, 6);
	assert.equal(result.bans, 7);
	assert.equal(result.jobs, 8);
	assert.equal(result.detections, 2);
	assert.equal(calls.detections.length, 2);
	assert.deepEqual(calls.detections.map((call) => call.where.guildId).sort(), [
		"g1",
		"g2",
	]);
});

test("runRetention tolerates a partial prisma client", async () => {
	const result = await retention.runRetention({});
	assert.equal(result.globalDays, 365);
	assert.equal(result.globalHashes, 0);
	assert.equal(result.detections, 0);
});
test("runRetention applies per-rule deleteAfterDays to resolved detections", async () => {
	const calls = [];
	const prisma = {
		altDetectionConfig: {
			findMany: async () => [
				{
					guildId: "g1",
					globalHashRetentionDays: 365,
					detectionRetentionDays: 365,
					rules: [
						{ minConfidence: 50, maxConfidence: 69, deleteAfterDays: 5 },
					],
				},
			],
		},
		altEvidence: { findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
		globalIpAssociation: { deleteMany: async () => ({ count: 0 }) },
		altObservation: { deleteMany: async () => ({ count: 0 }) },
		altAccount: { deleteMany: async () => ({ count: 0 }) },
		altNotification: { deleteMany: async () => ({ count: 0 }) },
		altAuditLog: { deleteMany: async () => ({ count: 0 }) },
		altBan: { deleteMany: async () => ({ count: 0 }) },
		altJob: { deleteMany: async () => ({ count: 0 }) },
		altDetection: {
			deleteMany: async (args) => {
				calls.push(args);
				return { count: 1 };
			},
		},
		altRelationship: { deleteMany: async () => ({ count: 0 }) },
	};
	const result = await retention.runRetention(prisma, new Date("2026-01-01T00:00:00Z"));
	assert.equal(result.ruleDetections, 1);
	assert.ok(calls.some((call) => call.where.confidence?.gte === 50));
});
