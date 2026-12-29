// Verification & alt-guard: engine (lib/altGuard.js) + API route coverage.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const GUARD_PATH = require.resolve(path.join(ROOT, "lib", "guildGuard.js"));
const LIB_PATH = require.resolve(path.join(ROOT, "lib", "altGuard.js"));
const ROUTE_PATH = "routes/api/data/guild-altguard.js";

const altGuard = require(LIB_PATH);

// ---- engine tests ----

test("hashIp is deterministic and guild-scoped", () => {
	altGuard.invalidateGuild();
	const a = altGuard.hashIp("g1", "203.0.113.7");
	const b = altGuard.hashIp("g1", "203.0.113.7");
	const c = altGuard.hashIp("g2", "203.0.113.7");
	assert.equal(a, b);
	assert.notEqual(a, c);
	assert.match(a, /^[0-9a-f]{64}$/);
	assert.ok(!a.includes("203.0.113.7"));
});

test("hashIp normalizes IPv4-mapped IPv6 and proxy lists", () => {
	assert.equal(
		altGuard.hashIp("g1", "::ffff:203.0.113.7"),
		altGuard.hashIp("g1", "203.0.113.7"),
	);
	assert.equal(
		altGuard.hashIp("g1", "203.0.113.7, 10.0.0.1"),
		altGuard.hashIp("g1", "203.0.113.7"),
	);
	assert.equal(altGuard.hashIp("g1", ""), null);
	assert.equal(altGuard.hashIp("", "203.0.113.7"), null);
});

test("subnetOf returns coarse networks", () => {
	assert.equal(altGuard.subnetOf("203.0.113.7"), "203.0.113.0/24");
	assert.equal(altGuard.subnetOf("2001:db8:1:2:3::1"), "2001:db8:1:2::/64");
	assert.equal(altGuard.subnetOf(""), null);
});

test("buildConfigData clamps numbers and sanitizes enums", () => {
	const data = altGuard.buildConfigData({
		enabled: true,
		altMinAccounts: 1,
		verifyLinkTtlMinutes: 99999,
		altSensitivity: "bogus",
		ipProvider: "local",
		verifyRoleId: "123456789012345678",
		unverifiedRoleId: "not-an-id",
		verifyDmMessage: "   ",
		altAutoActionDuration: "",
		vpnMaxAttempts: 3,
	});
	assert.equal(data.enabled, true);
	assert.equal(data.altMinAccounts, 2);
	assert.equal(data.verifyLinkTtlMinutes, 1440);
	assert.equal(data.altSensitivity, "medium");
	assert.equal(data.ipProvider, "local");
	assert.equal(data.verifyRoleId, "123456789012345678");
	assert.equal(data.unverifiedRoleId, null);
	assert.equal(data.verifyDmMessage, null);
	assert.equal(data.altAutoActionDuration, null);
	assert.equal(data.vpnMaxAttempts, 3);
});

test("buildConfigData keeps non-null text fields valid", () => {
	const data = altGuard.buildConfigData({ verifyButtonLabel: "   " });
	assert.equal(data.verifyButtonLabel, "Verify");
});

test("isExempt matches users and roles", () => {
	const cfg = {
		exemptions: [
			{ targetType: "user", targetId: "u1" },
			{ targetType: "role", targetId: "r1" },
		],
	};
	assert.equal(altGuard.isExempt(cfg, "u1", []), true);
	assert.equal(altGuard.isExempt(cfg, "u2", ["r1"]), true);
	assert.equal(altGuard.isExempt(cfg, "u2", ["r2"]), false);
	assert.equal(altGuard.isExempt(null, "u1", []), false);
});

test("messageFor substitutes placeholders and falls back to defaults", () => {
	const custom = altGuard.messageFor(
		{ altNotifyMessage: "Hi {guild}" },
		"altNotifyMessage",
		{ guild: "Test" },
	);
	assert.equal(custom, "Hi Test");
	assert.ok(altGuard.messageFor(null, "verifyDmMessage").includes("{link}"));
});

test("isSnowflake validates ids", () => {
	assert.equal(altGuard.isSnowflake("123456789012345678"), true);
	assert.equal(altGuard.isSnowflake("abc"), false);
	assert.equal(altGuard.isSnowflake(""), false);
});

// ---- route tests ----

function loadRoute(prisma) {
	const routePath = require.resolve(path.join(ROOT, ROUTE_PATH));
	const oldDb = require.cache[DB_PATH];
	const oldGuard = require.cache[GUARD_PATH];
	const oldRoute = require.cache[routePath];

	require.cache[DB_PATH] = {
		id: DB_PATH,
		filename: DB_PATH,
		loaded: true,
		exports: { prisma },
	};
	require.cache[GUARD_PATH] = {
		id: GUARD_PATH,
		filename: GUARD_PATH,
		loaded: true,
		exports: { requireGuildAccess: async () => ({ ok: true }) },
	};
	delete require.cache[routePath];

	const route = require(routePath);

	if (oldDb) require.cache[DB_PATH] = oldDb;
	else delete require.cache[DB_PATH];
	if (oldGuard) require.cache[GUARD_PATH] = oldGuard;
	else delete require.cache[GUARD_PATH];
	if (oldRoute) require.cache[routePath] = oldRoute;
	else delete require.cache[routePath];

	return route;
}

function makeReq(body) {
	return {
		session: { user: { id: "session-user" } },
		body,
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

function prismaMock(capture = []) {
	return {
		altGuardConfig: {
			findUnique: async () => null,
			create: async (args) => {
				capture.push({ kind: "configCreate", args });
				return { ...args.data, exemptions: [] };
			},
			upsert: async (args) => {
				capture.push({ kind: "config", args });
				return { guildId: args.where.guildId, ...args.create, exemptions: [] };
			},
		},
		altGuardExemption: {
			upsert: async (args) => {
				capture.push({ kind: "exemptAdd", args });
				return { ...args.create };
			},
			deleteMany: async (args) => {
				capture.push({ kind: "exemptRemove", args });
				return { count: 1 };
			},
		},
		altFlag: {
			findFirst: async (args) => {
				capture.push({ kind: "flagFind", args });
				return { id: args.where.id, guildId: args.where.guildId };
			},
			update: async (args) => {
				capture.push({ kind: "flagUpdate", args });
				return { id: args.where.id, ...args.data };
			},
			deleteMany: async () => ({ count: 0 }),
		},
		memberVerification: { deleteMany: async () => ({ count: 0 }) },
		ipAssociation: {
			findMany: async () => [],
			deleteMany: async () => ({ count: 0 }),
		},
		verificationLog: { deleteMany: async () => ({ count: 0 }) },
		ipLookupCache: { deleteMany: async () => ({ count: 0 }) },
		$transaction: async (ops) => Promise.all(ops),
	};
}

test("save upserts sanitized config and returns it", async () => {
	const captured = [];
	const route = loadRoute(prismaMock(captured));
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "g1",
			action: "save",
			enabled: true,
			altMinAccounts: 1,
			verifyRoleId: "123456789012345678",
		}),
		res,
	);
	assert.equal(res.body.ok, true);
	const cfgCall = captured.find((c) => c.kind === "config");
	assert.equal(cfgCall.args.where.guildId, "g1");
	assert.equal(cfgCall.args.create.altMinAccounts, 2);
	assert.equal(cfgCall.args.create.enabled, true);
	assert.equal(cfgCall.args.create.verifyRoleId, "123456789012345678");
});

test("missing guildId or action is rejected", async () => {
	const route = loadRoute(prismaMock());
	const res = makeRes();
	await route.handler(makeReq({ action: "save" }), res);
	assert.equal(res.statusCode, 400);
});

test("exempt-add rejects invalid target", async () => {
	const route = loadRoute(prismaMock());
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", action: "exempt-add", targetType: "user", targetId: "nope" }),
		res,
	);
	assert.equal(res.statusCode, 400);
});

test("exempt-add accepts a valid user", async () => {
	const captured = [];
	const route = loadRoute(prismaMock(captured));
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "g1",
			action: "exempt-add",
			targetType: "user",
			targetId: "123456789012345678",
		}),
		res,
	);
	assert.equal(res.body.ok, true);
	assert.equal(captured[0].kind, "configCreate");
	assert.equal(captured[1].args.create.targetId, "123456789012345678");
});

function flagActionSetup(member) {
	const flag = { id: "f1", guildId: "g1", userId: "u1", status: "pending" };
	const prisma = prismaMock();
	prisma.altFlag.findFirst = async () => ({ ...flag });
	prisma.altFlag.updateMany = async ({ where, data }) => {
		if (flag.status !== where.status) return { count: 0 };
		Object.assign(flag, data);
		return { count: 1 };
	};
	const req = makeReq({
		guildId: "g1",
		action: "flag-action",
		flagId: "f1",
		punishment: "kick",
	});
	req.app.locals.client = {
		guilds: {
			fetch: async () => ({ members: { fetch: async () => member } }),
		},
	};
	return { flag, req, route: loadRoute(prisma) };
}

test("flag-action applies the punishment and marks the flag actioned", async () => {
	let kicked = false;
	const { flag, req, route } = flagActionSetup({
		kick: async () => {
			kicked = true;
		},
	});
	const res = makeRes();
	await route.handler(req, res);
	assert.equal(res.body.ok, true);
	assert.equal(kicked, true);
	assert.equal(flag.status, "actioned");
	assert.equal(flag.actionTaken, "kick");
});

test("flag-action failures leave the flag pending", async () => {
	const missing = flagActionSetup(null);
	const res = makeRes();
	await missing.route.handler(missing.req, res);
	assert.equal(res.body.ok, false);
	assert.equal(missing.flag.status, "pending");

	const failing = flagActionSetup({
		kick: async () => {
			throw new Error("Missing Permissions");
		},
	});
	const failed = makeRes();
	await failing.route.handler(failing.req, failed);
	assert.equal(failed.body.ok, false);
	assert.match(failed.body.error, /Missing Permissions/);
	assert.equal(failing.flag.status, "pending");
});

test("nextVpnAttempt resets after the retry window", () => {
	const now = new Date("2026-01-01T12:00:00Z");
	const cfg = { vpnRetryTtlMinutes: 30 };
	const at = (minutes) => ({
		failedAttempts: 2,
		lastAttemptAt: new Date(now.getTime() - minutes * 60000),
	});
	assert.equal(altGuard.nextVpnAttempt(null, cfg, now), 1);
	assert.equal(altGuard.nextVpnAttempt(at(10), cfg, now), 3);
	assert.equal(altGuard.nextVpnAttempt(at(31), cfg, now), 1);
});

test("flag-review rejects an invalid status", async () => {
	const route = loadRoute(prismaMock());
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", action: "flag-review", flagId: "f1", status: "exploded" }),
		res,
	);
	assert.equal(res.statusCode, 400);
});

test("flag-review updates a known flag", async () => {
	const captured = [];
	const route = loadRoute(prismaMock(captured));
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", action: "flag-review", flagId: "f1", status: "dismissed" }),
		res,
	);
	assert.equal(res.body.ok, true);
	const upd = captured.find((c) => c.kind === "flagUpdate");
	assert.equal(upd.args.data.status, "dismissed");
	assert.equal(upd.args.data.reviewedBy, "session-user");
});

test("purge-user rejects an invalid id and accepts a valid one", async () => {
	const route = loadRoute(prismaMock());
	const bad = makeRes();
	await route.handler(makeReq({ guildId: "g1", action: "purge-user", userId: "x" }), bad);
	assert.equal(bad.statusCode, 400);

	const ok = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", action: "purge-user", userId: "123456789012345678" }),
		ok,
	);
	assert.equal(ok.body.ok, true);
});

test("unknown action is rejected", async () => {
	const route = loadRoute(prismaMock());
	const res = makeRes();
	await route.handler(makeReq({ guildId: "g1", action: "explode" }), res);
	assert.equal(res.statusCode, 400);
});
