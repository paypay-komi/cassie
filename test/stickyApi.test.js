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

function stickyClient(send) {
	return {
		channels: {
			fetch: async () => ({
				isTextBased: () => true,
				messages: { fetch: async () => null },
				send,
			}),
		},
	};
}

test("sticky refresh reports disabled, empty, and failed posts", async () => {
	const channelId = "100000000000000001";
	const run = async (row, client) => {
		const route = loadRoute("routes/api/data/guild-sticky.js", {
			stickyMessage: { findFirst: async () => ({ id: "s1", channelId, ...row }) },
		});
		const req = makeReq({ guildId: "g1", action: "refresh", channelId });
		req.app.locals.client = client;
		const res = makeRes();
		await route.handler(req, res);
		return res;
	};
	const ok = stickyClient(async () => ({ id: "m1" }));
	assert.equal((await run({ enabled: false, content: "hi" }, ok)).body.ok, false);
	assert.equal((await run({ enabled: true, content: "" }, ok)).body.ok, false);
	assert.equal((await run({ enabled: true, content: "hi" }, {})).body.ok, false);
	assert.equal((await run({ enabled: true, content: "hi" }, ok)).body.ok, true);
});

test("sticky save warns when posting fails and caps content at 2000", async () => {
	const channelId = "100000000000000001";
	const route = loadRoute("routes/api/data/guild-sticky.js", {
		stickyMessage: {
			upsert: async (args) => ({ id: "s1", enabled: true, ...args.create }),
		},
	});
	const failed = makeRes();
	await route.handler(makeReq({ guildId: "g1", action: "save", channelId, content: "hi" }), failed);
	assert.equal(failed.body.ok, true);
	assert.ok(failed.body.warning);

	const long = makeRes();
	await route.handler(makeReq({ guildId: "g1", action: "save", channelId, content: "x".repeat(2001) }), long);
	assert.equal(long.statusCode, 400);
});

test("sticky save keeps cached files for unchanged attachment URLs", async (t) => {
	const fs = require("node:fs");
	const sticky = require(path.join(ROOT, "lib", "sticky.js"));
	const id = `test-sticky-${process.pid}`;
	const channelId = "100000000000000001";
	t.after(() => sticky.removeAssets(id));

	const fetched = [];
	let expired = false;
	t.mock.method(globalThis, "fetch", async (url) => {
		fetched.push(url);
		return expired && url.endsWith("a.png") ? new Response("gone", { status: 404 }) : new Response("data");
	});

	const row = { id, guildId: "g1", channelId, enabled: false, attachments: null };
	const route = loadRoute("routes/api/data/guild-sticky.js", {
		stickyMessage: {
			upsert: async () => ({ ...row }),
			update: async ({ data }) => Object.assign(row, data),
		},
	});
	const save = async (urls) => {
		const res = makeRes();
		await route.handler(makeReq({
			guildId: "g1", action: "save", channelId, content: "hi",
			attachments: urls.map((url) => ({ url })),
		}), res);
		assert.equal(res.body.ok, true);
		return res.body.sticky.attachments;
	};

	const [first, second] = await save(["https://example.com/a.png", "https://example.com/b.png"]);
	expired = true;
	fetched.length = 0;
	const [added, kept] = await save(["https://example.com/c.png", "https://example.com/a.png"]);
	assert.deepEqual(fetched, ["https://example.com/c.png"]);
	assert.equal(kept.filePath, first.filePath);
	assert.equal(kept.failed, false);
	assert.ok(fs.existsSync(kept.filePath));
	assert.ok(fs.existsSync(added.filePath));
	assert.equal(fs.existsSync(second.filePath), false);
});
