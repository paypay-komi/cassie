// Route-level coverage for the dashboard theme pack and message override API.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(
	path.dirname(require.resolve("./themes.test.js")),
	"..",
);
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const GUARD_PATH = require.resolve(path.join(ROOT, "lib", "guildGuard.js"));

function makePrisma(initial = {}) {
	const state = {
		themePack: initial.themePack || "default",
		themeMessages: initial.themeMessages || null,
	};
	return {
		state,
		guildSettings: {
			async findUnique() {
				return {
					themePack: state.themePack,
					themeMessages: state.themeMessages,
				};
			},
			async upsert(args) {
				state.themePack =
					args.update?.themePack ??
					args.create?.themePack ??
					state.themePack;
				state.themeMessages =
					args.update?.themeMessages ??
					args.create?.themeMessages ??
					state.themeMessages;
				return state;
			},
		},
	};
}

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

function makeReq({ body = {}, query = {} } = {}) {
	return {
		session: { user: { id: "session-user" } },
		body,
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

test("theme GET returns packs, defaults, and overrides", async () => {
	const prisma = makePrisma({
		themePack: "default",
		themeMessages: { modLock: "custom" },
	});
	const route = loadRoute("routes/api/data/guild-theme.js", prisma);
	const res = makeRes();
	await route.handler(makeReq({ query: { guildId: "guild-1" } }), res);

	assert.equal(res.statusCode, 200);
	assert.equal(res.body.ok, true);
	assert.equal(res.body.themePack, "default");
	assert.ok(Array.isArray(res.body.packs));
	assert.ok(res.body.packs.some((pack) => pack.id === "default"));
	assert.equal(res.body.messages.modLock, "{emoji} {channel} locked \u2014 {reason}");
	assert.deepEqual(res.body.overrides, { modLock: "custom" });
});

test("theme POST rejects an unknown message key", async () => {
	const prisma = makePrisma();
	const route = loadRoute("routes/api/data/guild-theme-update.js", prisma);
	const res = makeRes();
	await route.handler(
		makeReq({ body: { guildId: "guild-1", key: "not-a-key", value: "x" } }),
		res,
	);

	assert.equal(res.statusCode, 400);
	assert.equal(res.body.ok, false);
});

test("theme POST stores and clears a message override", async () => {
	const prisma = makePrisma();
	const route = loadRoute("routes/api/data/guild-theme-update.js", prisma);

	let res = makeRes();
	await route.handler(
		makeReq({ body: { guildId: "guild-1", key: "modLock", value: "locked {channel}" } }),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.deepEqual(prisma.state.themeMessages, { modLock: "locked {channel}" });
	assert.deepEqual(res.body.overrides, { modLock: "locked {channel}" });

	res = makeRes();
	await route.handler(
		makeReq({ body: { guildId: "guild-1", key: "modLock", value: "" } }),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.deepEqual(prisma.state.themeMessages, {});
});

test("theme POST rejects an unknown pack", async () => {
	const prisma = makePrisma();
	const route = loadRoute("routes/api/data/guild-theme-update.js", prisma);
	const res = makeRes();
	await route.handler(
		makeReq({ body: { guildId: "guild-1", themePack: "does-not-exist" } }),
		res,
	);

	assert.equal(res.statusCode, 400);
	assert.equal(res.body.ok, false);
});

test("theme POST rejects an empty change set", async () => {
	const prisma = makePrisma();
	const route = loadRoute("routes/api/data/guild-theme-update.js", prisma);
	const res = makeRes();
	await route.handler(makeReq({ body: { guildId: "guild-1" } }), res);

	assert.equal(res.statusCode, 400);
	assert.equal(res.body.error, "no changes");
});
