const test = require("node:test");
const assert = require("node:assert/strict");

const signals = require("../lib/alt/signals");
const relationshipEngine = require("../lib/alt/relationshipEngine");

const A = "111111111111111101";
const B = "111111111111111102";
const G1 = "111111111111111201";
const G2 = "111111111111111202";
const G3 = "111111111111111203";
const G4 = "111111111111111204";

function makePrisma({ sharedRows, joinRows, bans }) {
	const evidence = [];
	return {
		evidence,
		altObservation: {
			findMany: async (args) => (args.distinct ? sharedRows : joinRows),
		},
		altBan: {
			findMany: async () => bans,
		},
		altEvidence: {
			findFirst: async ({ where }) =>
				evidence.find(
					(row) =>
						row.pairKey === where.pairKey &&
						row.type === where.type &&
						(row.guildId ?? null) === (where.guildId ?? null),
				) || null,
			findMany: async ({ where }) =>
				evidence.filter((row) => row.pairKey === where.pairKey),
			create: async ({ data }) => {
				const row = { id: `evidence-${evidence.length + 1}`, ...data };
				evidence.push(row);
				return row;
			},
			update: async ({ where, data }) => {
				const row = evidence.find((item) => item.id === where.id);
				Object.assign(row, data);
				return row;
			},
		},
		altRelationship: {
			upsert: async ({ where, create, update }) => ({
				id: "relationship-1",
				pairKey: where.pairKey,
				...create,
				...update,
			}),
			deleteMany: async () => ({ count: 0 }),
		},
	};
}

const now = Date.now();
const sharedRows = [
	{ userId: A, guildId: G1 },
	{ userId: A, guildId: G2 },
	{ userId: A, guildId: G3 },
	{ userId: B, guildId: G2 },
	{ userId: B, guildId: G3 },
	{ userId: B, guildId: G4 },
];
const joinRows = [
	{ userId: A, guildId: G2, observedAt: new Date(now) },
	{ userId: B, guildId: G2, observedAt: new Date(now + 2 * 60 * 1000) },
];
const bans = [
	{ userId: A, guildId: G2 },
	{ userId: A, guildId: G3 },
	{ userId: B, guildId: G2 },
	{ userId: B, guildId: G3 },
];

test("recordPairSignals records shared-server, join-timing, and ban-pattern evidence", async () => {
	const prisma = makePrisma({ sharedRows, joinRows, bans });
	const result = await signals.recordPairSignals({
		prisma,
		config: {
			sharedServersMin: 2,
			sharedServerWeight: 25,
			joinTimingWeight: 20,
			banPatternWeight: 40,
		},
		userAId: A,
		userBId: B,
		excludeGuildId: G1,
	});

	assert.equal(prisma.evidence.length, 3);
	assert.deepEqual(
		[...result.types].sort(),
		["ban_pattern", "join_timing", "shared_server"],
	);
	assert.equal(result.confidence, 64);
});

test("recordPairSignals ignores the guild where the scan is running", async () => {
	const prisma = makePrisma({ sharedRows, joinRows: [], bans: [] });
	const result = await signals.recordPairSignals({
		prisma,
		config: {
			sharedServersMin: 2,
			sharedServerWeight: 25,
			joinTimingWeight: 20,
			banPatternWeight: 40,
		},
		userAId: A,
		userBId: B,
		excludeGuildId: G2,
	});

	assert.equal(prisma.evidence.length, 0);
	assert.equal(result, null);
});

test("recordPairSignals honors disabled weights and the join window", async () => {
	const lateJoinRows = [
		{ userId: A, guildId: G2, observedAt: new Date(now) },
		{ userId: B, guildId: G2, observedAt: new Date(now + 30 * 60 * 1000) },
	];
	const prisma = makePrisma({ sharedRows, joinRows: lateJoinRows, bans });
	const result = await signals.recordPairSignals({
		prisma,
		config: {
			sharedServersMin: 2,
			sharedServerWeight: 25,
			joinTimingWeight: 0,
			banPatternWeight: 40,
		},
		userAId: A,
		userBId: B,
		excludeGuildId: G1,
	});

	assert.deepEqual([...result.types].sort(), ["ban_pattern", "shared_server"]);
	assert.equal(prisma.evidence.length, 2);
	assert.ok(!result.types.includes("join_timing"));
});

test("pairKey rejects self pairs", () => {
	assert.equal(relationshipEngine.pairKey(A, A), null);
	assert.equal(relationshipEngine.pairKey(A, B), `${A}:${B}`);
});