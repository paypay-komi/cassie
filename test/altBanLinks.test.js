const { test } = require("node:test");
const assert = require("node:assert/strict");
const { enrichBansWithLinks } = require("../lib/alt/banLinks");

const baseConfig = {
	enabled: true,
	globalIpMatchingEnabled: true,
	useGlobalIpForConfidence: true,
	guildIpEnabled: true,
	guildIpWeight: 80,
	subnetEnabled: true,
	subnetWeight: 60,
	globalIpEnabled: true,
	globalIpWeight: 70,
	deviceFpEnabled: true,
	deviceFpWeight: 75,
};

test("enrichBansWithLinks attaches detection alts and relationship peers", async () => {
	const bans = [{ id: "b1", userId: "seed1", guildId: "g1" }];
	const prisma = {
		altDetection: {
			findMany: async () => [
				{
					id: "d1",
					targetUserId: "alt1",
					bannedUserId: "seed1",
					confidence: 90,
					confidenceLabel: "high",
					status: "pending",
					types: ["guild_ip"],
					pathUserIds: ["seed1", "alt1"],
					hops: 1,
				},
			],
		},
		altRelationship: {
			findMany: async () => [
				{
					userAId: "seed1",
					userBId: "peer2",
					types: ["guild_ip"],
					confidence: 80,
				},
			],
		},
	};

	const out = await enrichBansWithLinks(prisma, "g1", bans, baseConfig);
	assert.equal(out.length, 1);
	const ids = out[0].linkedAccounts.map((l) => l.userId).sort();
	assert.deepEqual(ids, ["alt1", "peer2"]);
	const alt = out[0].linkedAccounts.find((l) => l.userId === "alt1");
	assert.equal(alt.role, "linked_alt");
	assert.equal(alt.confidence, 90);
});

test("enrichBansWithLinks shows seed ban when viewing an alt ban", async () => {
	const bans = [{ id: "b2", userId: "alt1", guildId: "g1" }];
	const prisma = {
		altDetection: {
			findMany: async () => [
				{
					id: "d1",
					targetUserId: "alt1",
					bannedUserId: "seed1",
					confidence: 88,
					confidenceLabel: "high",
					status: "actioned",
					types: ["guild_ip"],
					pathUserIds: ["seed1", "alt1"],
					hops: 1,
				},
			],
		},
		altRelationship: { findMany: async () => [] },
	};
	const out = await enrichBansWithLinks(prisma, "g1", bans, baseConfig);
	assert.equal(out[0].linkedAccounts[0].userId, "seed1");
	assert.equal(out[0].linkedAccounts[0].role, "seed_ban");
});

test("enrichBansWithLinks does not cross-attach edges from other bans in the batch", async () => {
	const bans = [
		{ id: "b1", userId: "ban1", guildId: "g1" },
		{ id: "b2", userId: "ban2", guildId: "g1" },
	];
	const prisma = {
		altDetection: { findMany: async () => [] },
		altRelationship: {
			// Batch query returns both; ban2 must not inherit ban1's peer.
			findMany: async () => [
				{
					userAId: "ban1",
					userBId: "peerOnlyForBan1",
					types: ["guild_ip"],
					confidence: 90,
				},
			],
		},
	};
	const out = await enrichBansWithLinks(prisma, "g1", bans, baseConfig);
	assert.deepEqual(
		out.find((b) => b.userId === "ban1").linkedAccounts.map((l) => l.userId),
		["peerOnlyForBan1"],
	);
	assert.deepEqual(
		out.find((b) => b.userId === "ban2").linkedAccounts.map((l) => l.userId),
		[],
	);
});

test("enrichBansWithLinks ignores subnet-only relationships on the ban list", async () => {
	const bans = [{ id: "b1", userId: "ban1", guildId: "g1" }];
	const prisma = {
		altDetection: { findMany: async () => [] },
		altRelationship: {
			findMany: async () => [
				{
					userAId: "ban1",
					userBId: "subnetPeer",
					types: ["subnet"],
					confidence: 60,
				},
			],
		},
	};
	const out = await enrichBansWithLinks(prisma, "g1", bans, baseConfig);
	assert.deepEqual(out[0].linkedAccounts, []);
});
