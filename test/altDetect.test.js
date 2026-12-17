// Alt-account matching: exact/subnet matching, thresholds and sensitivity.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const altDetect = require(path.join(ROOT, "lib", "altDetect.js"));

const GUILD = "g1";
const SELF = "u1";
const HASH = "hash-a";
const SUBNET = "subnet-a";

function prisma(rows) {
	return { ipAssociation: { findMany: async () => rows } };
}

const baseCfg = {
	altDetectionEnabled: true,
	altMinAccounts: 2,
	altConfidenceMin: 70,
	altSensitivity: "medium",
	subnetMatching: false,
};

test("disabled detection never flags", async () => {
	const out = await altDetect.checkAlts({
		prisma: prisma([]),
		guildId: GUILD,
		userId: SELF,
		ipHash: HASH,
		cfg: { ...baseCfg, altDetectionEnabled: false },
	});
	assert.equal(out.flagged, false);
});

test("exact hash match flags with high confidence", async () => {
	const out = await altDetect.checkAlts({
		prisma: prisma([{ userId: "u2", ipHash: HASH, subnetHash: null }]),
		guildId: GUILD,
		userId: SELF,
		ipHash: HASH,
		cfg: baseCfg,
	});
	assert.equal(out.flagged, true);
	assert.equal(out.matchType, "exact");
	assert.equal(out.accountCount, 2);
	assert.equal(out.confidence, 90);
	assert.deepEqual(out.matchedUserIds, ["u2"]);
});

test("a lone account does not flag", async () => {
	const out = await altDetect.checkAlts({
		prisma: prisma([]),
		guildId: GUILD,
		userId: SELF,
		ipHash: HASH,
		cfg: baseCfg,
	});
	assert.equal(out.flagged, false);
});

test("subnet match only applies when subnetMatching is on", async () => {
	const rows = [{ userId: "u2", ipHash: "other", subnetHash: SUBNET }];
	const off = await altDetect.checkAlts({
		prisma: prisma(rows),
		guildId: GUILD,
		userId: SELF,
		ipHash: HASH,
		subnetHash: SUBNET,
		cfg: baseCfg,
	});
	assert.equal(off.flagged, false);

	const on = await altDetect.checkAlts({
		prisma: prisma(rows),
		guildId: GUILD,
		userId: SELF,
		ipHash: HASH,
		subnetHash: SUBNET,
		cfg: { ...baseCfg, subnetMatching: true, altConfidenceMin: 50 },
	});
	assert.equal(on.flagged, true);
	assert.equal(on.matchType, "subnet");
	assert.equal(on.confidence, 60);
});

test("subnet confidence below the minimum is not flagged", async () => {
	const out = await altDetect.checkAlts({
		prisma: prisma([{ userId: "u2", ipHash: "other", subnetHash: SUBNET }]),
		guildId: GUILD,
		userId: SELF,
		ipHash: HASH,
		subnetHash: SUBNET,
		cfg: { ...baseCfg, subnetMatching: true, altConfidenceMin: 70 },
	});
	assert.equal(out.flagged, false);
});

test("low sensitivity raises the account threshold", async () => {
	const rows = [{ userId: "u2", ipHash: HASH, subnetHash: null }];
	const medium = await altDetect.checkAlts({
		prisma: prisma(rows),
		guildId: GUILD,
		userId: SELF,
		ipHash: HASH,
		cfg: baseCfg,
	});
	assert.equal(medium.flagged, true);

	const low = await altDetect.checkAlts({
		prisma: prisma(rows),
		guildId: GUILD,
		userId: SELF,
		ipHash: HASH,
		cfg: { ...baseCfg, altSensitivity: "low" },
	});
	assert.equal(low.flagged, false);
});

test("shared device digest flags even on different IPs", async () => {
	const DEVICE = "device-hash-1";
	const client = {
		ipAssociation: {
			findMany: async () => [{ userId: "u2", ipHash: "other", subnetHash: null }],
		},
		deviceAssociation: {
			findMany: async ({ where }) =>
				where.deviceHash === DEVICE ? [{ userId: "u2" }] : [],
		},
	};
	const out = await altDetect.checkAlts({
		prisma: client,
		guildId: GUILD,
		userId: SELF,
		ipHash: HASH,
		deviceHash: DEVICE,
		cfg: { ...baseCfg, altConfidenceMin: 70 },
	});
	assert.equal(out.flagged, true);
	assert.equal(out.matchType, "device");
	assert.ok(out.confidence >= 70);
	assert.deepEqual(out.matchedUserIds, ["u2"]);
});
