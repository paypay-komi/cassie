// Route-level coverage for the dashboard activity endpoint.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(
	path.dirname(require.resolve("./activity.test.js")),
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

function makeReq({ query = {} } = {}) {
	return {
		session: { user: { id: "session-user" } },
		query,
		app: { locals: { client: {} } },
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

test("activity GET returns totals, hourly buckets, and top members", async () => {
	const prisma = {
		guildActivityHourly: {
			async findMany() {
				return [];
			},
		},
		guildActivityChannel: {
			async findMany() {
				return [];
			},
		},
		guildMemberActivity: {
			async findMany() {
				return [];
			},
		},
		guildVoiceSession: {
			async findMany() {
				return [];
			},
		},
	};

	const route = loadRoute("routes/api/data/guild-activity.js", prisma);
	const res = makeRes();
	await route.handler(makeReq({ query: { guildId: "guild-1", days: "7" } }), res);

	assert.equal(res.statusCode, 200);
	assert.equal(res.body.ok, true);
	assert.equal(res.body.days, 7);
	assert.equal(res.body.totalMessages, 0);
	assert.equal(res.body.rows.length, 7);
	assert.deepEqual(res.body.topMessages, []);
	assert.deepEqual(res.body.topVoice, []);
});

test("activity GET requires a guildId", async () => {
	const route = loadRoute("routes/api/data/guild-activity.js", {});
	const res = makeRes();
	await route.handler(makeReq({ query: {} }), res);
	assert.equal(res.statusCode, 400);
	assert.equal(res.body.ok, false);
});
