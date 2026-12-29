// Route-level coverage for the inactivity config, exemption and scan endpoints.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(
	path.dirname(require.resolve("./automod.test.js")),
	"..",
);
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const GUARD_PATH = require.resolve(path.join(ROOT, "lib", "guildGuard.js"));

function loadRoute(relativePath, prisma) {
	const routePath = require.resolve(path.join(ROOT, relativePath));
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

test("inactivity config clamps numbers and cleans the ignore list", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-inactivity.js", {
		automodInactivityConfig: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { guildId: "guild-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			config: {
				thresholdDays: 0,
				scanIntervalDays: 500,
				banDeleteSeconds: 99999999,
				ignoreChannelIds: ["100000000000000001", "bad", "100000000000000001"],
				actionBan: true,
			},
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.thresholdDays, 1);
	assert.equal(captured.create.scanIntervalDays, 90);
	assert.equal(captured.create.banDeleteSeconds, 604800);
	assert.deepEqual(captured.create.ignoreChannelIds, ["100000000000000001"]);
	assert.equal(captured.create.actionBan, true);
});

test("inactivity config accepts duration strings for ban delete", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-inactivity.js", {
		automodInactivityConfig: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { guildId: "guild-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "guild-1", config: { banDeleteSeconds: "7d" } }),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.banDeleteSeconds, 604800);
});

test("inactivity config rejects an unparseable ban delete", async () => {
	const route = loadRoute("routes/api/data/guild-automod-inactivity.js", {
		automodInactivityConfig: {
			findUnique: async () => null,
			upsert: async () => ({}),
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "guild-1", config: { banDeleteSeconds: "soon" } }),
		res,
	);
	assert.equal(res.statusCode, 400);
});

test("inactivity config stamps trackingSince when first enabled", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-inactivity.js", {
		automodInactivityConfig: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { guildId: "guild-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "guild-1", config: { enabled: true } }),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.ok(captured.create.trackingSince instanceof Date);
});

test("inactivity config rejects an invalid log channel", async () => {
	const route = loadRoute("routes/api/data/guild-automod-inactivity.js", {
		automodInactivityConfig: { upsert: async () => ({}) },
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "guild-1", config: { logChannelId: "nope" } }),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.match(res.body.error, /log channel/i);
});

test("inactivity exemption rejects an invalid target", async () => {
	const route = loadRoute(
		"routes/api/data/guild-automod-inactivity-exemption.js",
		{},
	);
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "guild-1", action: "add", targetId: "x", targetType: "role" }),
		res,
	);
	assert.equal(res.statusCode, 400);
});

test("inactivity exemption stores valid role and user entries", async () => {
	let captured;
	const route = loadRoute(
		"routes/api/data/guild-automod-inactivity-exemption.js",
		{
			automodConfig: { upsert: async () => ({}) },
			automodInactivityConfig: { upsert: async () => ({}) },
			automodInactivityExemption: {
				upsert: async (args) => {
					captured = args;
					return { id: "ex-1", ...args.create };
				},
			},
		},
	);
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			targetId: "100000000000000002",
			targetType: "role",
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.targetType, "role");
	assert.equal(captured.create.targetId, "100000000000000002");
});

test("inactivity scan history returns stored scans", async () => {
	const route = loadRoute("routes/api/data/guild-automod-inactivity-scan.js", {
		inactivityScan: {
			findMany: async () => [
				{ id: "s1", guildId: "guild-1", trigger: "auto", status: "completed" },
			],
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "guild-1", action: "history" }),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(res.body.scans.length, 1);
	assert.equal(res.body.scans[0].id, "s1");
});

test("inactivity release runs on the owning shard with separate arguments", async () => {
	const route = loadRoute("routes/api/data/guild-automod-inactivity-scan.js", {});
	const calls = [];
	const inactivity = {
		releaseForGuild: async (c, guildId, userId, options) => {
			if (!c.guilds.cache.has(guildId)) return { ok: false, error: "guild_unavailable" };
			calls.push([userId, options]);
			return { ok: true };
		},
	};
	const shards = [
		{ inactivity, guilds: { cache: new Map() } },
		{ inactivity, guilds: { cache: new Map([["guild-1", {}]]) } },
	];
	const req = makeReq({ guildId: "guild-1", action: "release", userId: "100000000000000001" });
	req.app.locals.client = {
		inactivity,
		shard: { broadcastEval: (fn, { context }) => Promise.all(shards.map((c) => fn(c, context))) },
	};
	const res = makeRes();
	await route.handler(req, res);
	assert.equal(res.body.ok, true);
	assert.deepEqual(calls, [["100000000000000001", { moderatorId: req.session.user.id }]]);
});
