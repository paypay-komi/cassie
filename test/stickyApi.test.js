// Route-level coverage for the sticky messages API.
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

test("sticky save upserts content", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-sticky.js", {
		stickyMessage: {
			upsert: async (args) => {
				captured = args;
				return { id: "s1", guildId: "g1", channelId: args.where.guildId_channelId.channelId, ...args.create };
			},
			findFirst: async () => null,
			update: async () => ({}),
			deleteMany: async () => ({ count: 0 }),
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "g1",
			action: "save",
			channelId: "100000000000000001",
			content: "hello",
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.content, "hello");
});

test("sticky save rejects an invalid channel", async () => {
	const route = loadRoute("routes/api/data/guild-sticky.js", {
		stickyMessage: { upsert: async () => ({}) },
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", action: "save", channelId: "nope", content: "x" }),
		res,
	);
	assert.equal(res.statusCode, 400);
});

test("sticky remove deletes the row", async () => {
	let deleted = false;
	const route = loadRoute("routes/api/data/guild-sticky.js", {
		stickyMessage: {
			findFirst: async () => ({ id: "s1", channelId: "100000000000000001" }),
			deleteMany: async () => {
				deleted = true;
				return { count: 1 };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", action: "remove", channelId: "100000000000000001" }),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(deleted, true);
});

test("sticky toggle 404s when missing", async () => {
	const route = loadRoute("routes/api/data/guild-sticky.js", {
		stickyMessage: { findFirst: async () => null },
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", action: "toggle", channelId: "100000000000000001", enabled: false }),
		res,
	);
	assert.equal(res.statusCode, 404);
});

test("sticky toggle updates enabled", async () => {
	let updated;
	const route = loadRoute("routes/api/data/guild-sticky.js", {
		stickyMessage: {
			findFirst: async () => ({
				id: "s1",
				guildId: "g1",
				channelId: "100000000000000001",
				enabled: true,
			}),
			update: async (args) => {
				updated = args;
				return {};
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", action: "toggle", channelId: "100000000000000001", enabled: false }),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(updated.data.enabled, false);
});
