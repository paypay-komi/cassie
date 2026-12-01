const test = require("node:test");
const assert = require("node:assert/strict");

const joinScan = require("../lib/alt/joinScan");

const GUILD = "123456789012345678";
const BANNED = "111111111111111111";
const TARGET = "222222222222222222";

function fakeClient() {
	const member = {
		id: TARGET,
		user: { bot: false },
		roles: { cache: new Map() },
	};
	return {
		user: { id: "999999999999999999" },
		guilds: {
			cache: new Map([
				[
					GUILD,
					{
						id: GUILD,
						name: "Test Guild",
						members: {
							cache: new Map([[TARGET, member]]),
							fetch: async (id) => (id === TARGET ? member : null),
						},
						channels: { cache: new Map(), fetch: async () => null },
					},
				],
			]),
			fetch: async () => null,
		},
	};
}

function fakePrisma() {
	const created = [];
	return {
		created,
		altGuardConfig: { findUnique: async () => null },
		altBan: {
			findMany: async ({ where }) =>
				where?.active ? [{ userId: BANNED }] : [],
		},
		altRelationship: {
			findMany: async () => [
				{
					id: "rel-1",
					pairKey: `${BANNED}:${TARGET}`,
					userAId: BANNED,
					userBId: TARGET,
					confidence: 90,
					types: ["guild_ip"],
					hasDirectIp: true,
				},
			],
			upsert: async ({ create, update }) => ({ ...create, ...update }),
			deleteMany: async () => ({ count: 0 }),
		},
		altEvidence: {
			findMany: async ({ where }) =>
				where?.pairKey?.in
					? [{ id: "evidence-1", type: "guild_ip" }]
					: [],
		},
		altObservation: { findMany: async () => [] },
		altDetection: {
			findUnique: async () => null,
			create: async ({ data }) => {
				created.push(data);
				return { id: "det-1", ...data };
			},
			update: async ({ where, data }) => ({ id: where.id, ...data }),
		},
		altAuditLog: { create: async () => ({}) },
	};
}

test("future-join scan checks a new member against active bans", async () => {
	const prisma = fakePrisma();
	const result = await joinScan.scanMember({
		client: fakeClient(),
		prisma,
		guildId: GUILD,
		userId: TARGET,
		config: {
			enabled: true,
			banChecksEnabled: true,
			checkExistingMembersOnBan: false,
			maxAccountsPerInvestigation: 25,
			banTriggerDepth: -1,
			maxPathHops: 2,
			maxAccountsPerCheck: 100,
			maxRelationshipsPerNode: 500,
			globalIpMatchingEnabled: true,
			useGlobalIpForConfidence: true,
			guildIpWeight: 90,
			sharedServerWeight: 0,
			joinTimingWeight: 0,
			banPatternWeight: 0,
			minConfidence: 50,
			indirectMinConfidence: 50,
			allowIndirectDetection: true,
			notifyEnabled: false,
			autoEnforceEnabled: false,
			rules: [],
			exemptions: [],
		},
	});
	assert.equal(result.scans, 1);
	assert.equal(prisma.created.length, 1);
	assert.equal(prisma.created[0].targetUserId, TARGET);
	assert.equal(prisma.created[0].bannedUserId, BANNED);
});

test("future-join scan is skipped when existing-member checks are on", async () => {
	const prisma = fakePrisma();
	const result = await joinScan.scanMember({
		client: fakeClient(),
		prisma,
		guildId: GUILD,
		userId: TARGET,
		config: {
			enabled: true,
			banChecksEnabled: true,
			checkExistingMembersOnBan: true,
		},
	});
	assert.equal(result.skipped, true);
	assert.equal(prisma.created.length, 0);
});