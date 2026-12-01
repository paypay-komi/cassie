// Retention purge: counts deletions per configured guild plus expired cache.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const retention = require(path.join(ROOT, "startuptasks", "schedulers", "altGuardRetention.js"));

test("runDue purges per-guild data and expired lookup cache", async () => {
	const calls = [];
	const mk = (name, count) => ({
		deleteMany: async () => {
			calls.push(name);
			return { count };
		},
	});
	const client = {
		db: {
			prisma: {
				altGuardConfig: { findMany: async () => [{ guildId: "g1", retentionDays: 30 }] },
				memberVerification: mk("member", 2),
				ipAssociation: mk("assoc", 3),
				altFlag: mk("flag", 1),
				verificationLog: mk("log", 4),
				ipLookupCache: mk("cache", 5),
				$transaction: async (ops) => Promise.all(ops),
			},
		},
	};
	retention.running = true;
	await retention.runDue(client);
	assert.ok(calls.includes("flag"));
	assert.ok(calls.includes("log"));
	assert.ok(calls.includes("cache"));
	assert.ok(!calls.includes("member"), "hashes/verification records must be kept");
	assert.ok(!calls.includes("assoc"), "IP hashes must be kept forever");
});

test("runDue tolerates a missing prisma client", async () => {
	await assert.doesNotReject(() => retention.runDue({ db: {} }));
});
