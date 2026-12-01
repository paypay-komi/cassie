// Verification (alt-guard stage 2): signed tokens + public /api/verify route.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const LIB_PATH = require.resolve(path.join(ROOT, "lib", "verifyToken.js"));
const ALT_PATH = require.resolve(path.join(ROOT, "lib", "altGuard.js"));
const ROUTE_PATH = "routes/api/verify.js";

const { createToken, verifyToken, buildVerifyUrl } = require(LIB_PATH);
const altGuard = require(ALT_PATH);
const altConfig = require(path.join(ROOT, "lib", "alt", "config"));

const GUILD = "123456789012345678";
const USER = "987654321098765432";

process.env.ALTGUARD_GLOBAL_HASH_SECRET_V1 = "test-global-hash-secret";
process.env.ALTGUARD_GLOBAL_HASH_VERSION = "v1";

// ---- token tests ----

test("verify token round-trips guild and user", () => {
	const v = verifyToken(createToken(GUILD, USER));
	assert.ok(v);
	assert.equal(v.guildId, GUILD);
	assert.equal(v.userId, USER);
	assert.equal(v.scope, undefined);
});

test("tampered and malformed tokens are rejected", () => {
	const t = createToken(GUILD, USER);
	const parts = t.split(".");
	const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${"0".repeat(64)}`;
	assert.equal(verifyToken(tampered), null);
	assert.equal(verifyToken("nope"), null);
	assert.equal(verifyToken(""), null);
	assert.equal(verifyToken(undefined), null);
});

test("expired verify token is rejected", () => {
	assert.equal(verifyToken(createToken(GUILD, USER, -1000)), null);
});

test("buildVerifyUrl uses BASE_URL", () => {
	const old = process.env.BASE_URL;
	try {
		delete process.env.BASE_URL;
		assert.equal(buildVerifyUrl(GUILD, USER), "");

		process.env.BASE_URL = "https://example.test/";
		const url = buildVerifyUrl(GUILD, USER);
		assert.match(url, /^https:\/\/example\.test\/verify\?token=/);
		const token = url.slice(url.indexOf("token=") + 6);
		assert.equal(verifyToken(token).userId, USER);
	} finally {
		if (old === undefined) delete process.env.BASE_URL;
		else process.env.BASE_URL = old;
	}
});

// ---- route tests ----

function loadRoute(prisma) {
	const routePath = require.resolve(path.join(ROOT, ROUTE_PATH));
	const oldDb = require.cache[DB_PATH];
	const oldRoute = require.cache[routePath];
	require.cache[DB_PATH] = {
		id: DB_PATH,
		filename: DB_PATH,
		loaded: true,
		exports: { prisma },
	};
	delete require.cache[routePath];
	const route = require(routePath);
	if (oldDb) require.cache[DB_PATH] = oldDb;
	else delete require.cache[DB_PATH];
	if (oldRoute) require.cache[routePath] = oldRoute;
	else delete require.cache[routePath];
	return route;
}

function makeReq(body) {
	return {
		body,
		ip: "203.0.113.9",
		app: { locals: { client: {} } },
		query: {},
	};
}

function makeRes() {
	const res = {
		statusCode: 200,
		body: null,
		status(code) {
			res.statusCode = code;
			return res;
		},
		json(body) {
			res.body = body;
			return res;
		},
	};
	return res;
}

function prismaMock({ cfg = {}, capture = {}, assocRows = [], altCfg = null, globalRows = [] } = {}) {
	const config = {
		guildId: GUILD,
		enabled: true,
		verificationEnabled: true,
		retentionDays: 90,
		subnetMatching: false,
		...cfg,
	};
	return {
		altGuardConfig: { findUnique: async () => config },
		memberVerification: {
			upsert: async (a) => {
				capture.memberUpsert = a;
				return a.create;
			},
			findUnique: async () => null,
		},
		ipAssociation: {
			upsert: async (a) => {
				capture.assocUpsert = a;
				return a.create;
			},
			findMany: async () => assocRows,
		},
		verificationLog: {
			create: async (a) => {
				capture.log = a;
				return a.data;
			},
		},
		altFlag: {
			create: async (a) => {
				capture.altFlag = a;
				return a.data;
			},
		},
		altDetectionConfig: {
			findUnique: async () => altCfg,
			upsert: async (a) => ({ ...a.create, rules: [], exemptions: [] }),
		},
		altEnforcementRule: { createMany: async () => ({ count: 0 }) },
		globalIpAssociation: {
			upsert: async (a) => {
				capture.globalUpsert = a;
				return a.create;
			},
			findMany: async () => globalRows,
		},
		altAccount: { upsert: async (a) => a.create },
		altObservation: { create: async (a) => a.data },
		altEvidence: {
			findFirst: async () => null,
			findMany: async () => [],
			create: async (a) => {
				capture.evidence = capture.evidence || [];
				capture.evidence.push(a.data);
				return a.data;
			},
			update: async (a) => a.data,
		},
		altRelationship: {
			upsert: async (a) => a.create,
			deleteMany: async () => ({ count: 0 }),
		},
		ipLookupCache: { deleteMany: async () => ({ count: 0 }) },
		$transaction: async (ops) => Promise.all(ops),
	};
}

test("invalid token is rejected with 401", async () => {
	const route = loadRoute(prismaMock());
	const res = makeRes();
	await route.handler(makeReq({ token: "bad", consent: true }), res);
	assert.equal(res.statusCode, 401);
});

test("verify proceeds without a consent field", async () => {
	altGuard.invalidateGuild(GUILD);
	const route = loadRoute(prismaMock());
	const res = makeRes();
	await route.handler(makeReq({ token: createToken(GUILD, USER) }), res);
	assert.equal(res.statusCode, 200);
	assert.equal(res.body.ok, true);
});

test("verify rejects when the guild is inactive", async () => {
	altGuard.invalidateGuild(GUILD);
	const route = loadRoute(prismaMock({ cfg: { enabled: false } }));
	const res = makeRes();
	await route.handler(
		makeReq({ token: createToken(GUILD, USER), consent: true }),
		res,
	);
	assert.equal(res.statusCode, 400);
});

test("verify records a hashed association and returns ok", async () => {
	altGuard.invalidateGuild(GUILD);
	const capture = {};
	const route = loadRoute(prismaMock({ capture }));
	const res = makeRes();
	await route.handler(
		makeReq({ token: createToken(GUILD, USER), consent: true }),
		res,
	);
	assert.equal(res.body.ok, true);
	assert.equal(res.body.verified, true);
	assert.equal(capture.memberUpsert.create.status, "verified");
	const stored = capture.assocUpsert.create.ipHash;
	assert.match(stored, /^[0-9a-f]{64}$/);
	assert.ok(!stored.includes("203.0.113.9"));
});

test("alt detection creates a pending flag on a shared hash", async () => {
	altGuard.invalidateGuild(GUILD);
	const sharedHash = altGuard.hashIp(GUILD, "203.0.113.9");
	const capture = {};
	const route = loadRoute(
		prismaMock({
			capture,
			assocRows: [{ userId: "555555555555555555", ipHash: sharedHash, subnetHash: null }],
			cfg: { altDetectionEnabled: true, altMinAccounts: 2, altConfidenceMin: 70 },
		}),
	);
	const res = makeRes();
	await route.handler(
		makeReq({ token: createToken(GUILD, USER), consent: true }),
		res,
	);
	assert.equal(res.body.ok, true);
	assert.ok(capture.altFlag, "expected an AltFlag to be created");
	assert.equal(capture.altFlag.data.status, "pending");
	assert.equal(capture.altFlag.data.accountCount, 2);
	assert.deepEqual(capture.altFlag.data.matchedUserIds, ["555555555555555555"]);
});

const ALT_BASE = {
	guildId: GUILD,
	enabled: true,
	globalIpMatchingEnabled: true,
	globalIpEnabled: true,
	guildIpEnabled: true,
	subnetEnabled: true,
	useGlobalIpForConfidence: true,
	globalIpWeight: 70,
	guildIpWeight: 90,
	subnetWeight: 60,
	sharedServerWeight: 25,
	joinTimingWeight: 20,
	banPatternWeight: 40,
	rules: [],
	exemptions: [],
};

test("global matching creates cross-guild global evidence", async () => {
	altGuard.invalidateGuild(GUILD);
	altConfig.invalidate(GUILD);
	const capture = {};
	const other = "555555555555555555";
	const route = loadRoute(
		prismaMock({
			capture,
			altCfg: { ...ALT_BASE },
			globalRows: [{ userId: other }],
		}),
	);
	const res = makeRes();
	await route.handler(
		makeReq({ token: createToken(GUILD, USER), consent: true }),
		res,
	);
	assert.equal(res.body.ok, true);
	const global = (capture.evidence || []).find(
		(row) => row.type === "global_ip" && (row.userAId === other || row.userBId === other),
	);
	assert.ok(global);
	assert.equal(global.guildId, GUILD);
	assert.equal(global.weight, 70);
});

test("global matching disabled does not create global evidence", async () => {
	altGuard.invalidateGuild(GUILD);
	altConfig.invalidate(GUILD);
	const capture = {};
	const route = loadRoute(
		prismaMock({
			capture,
			altCfg: { ...ALT_BASE, globalIpMatchingEnabled: false },
			globalRows: [{ userId: "555555555555555555" }],
		}),
	);
	const res = makeRes();
	await route.handler(
		makeReq({ token: createToken(GUILD, USER), consent: true }),
		res,
	);
	assert.equal(res.body.ok, true);
	assert.ok(
		!(capture.evidence || []).some((row) => row.type === "global_ip"),
	);
});
