// Honeypot: engine (lib/honeypot.js) + API route coverage.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const GUARD_PATH = require.resolve(path.join(ROOT, "lib", "guildGuard.js"));
const LIB_PATH = require.resolve(path.join(ROOT, "lib", "honeypot.js"));

const honeypot = require(LIB_PATH);

function cfg(overrides = {}) {
	return {
		id: "c1",
		guildId: "g1",
		channelId: "h1",
		enabled: true,
		action: "warn",
		timeoutSeconds: null,
		deleteMessage: true,
		includeBots: false,
		notifyDm: false,
		createCase: true,
		alertChannelId: null,
		reason: null,
		...overrides,
	};
}

function prismaMock({ channels = [], exemptions = [] } = {}) {
	const created = [];
	return {
		created,
		honeypotChannel: { findMany: async () => channels },
		honeypotExemption: { findMany: async () => exemptions },
		moderationCase: {
			aggregate: async () => ({ _max: { caseNumber: 0 } }),
			create: async (args) => {
				created.push(args.data);
				return { caseNumber: created.length, ...args.data };
			},
		},
	};
}

function makeScenario({ channelId = "h1", memberRoles = {}, authorBot = false } = {}) {
	const calls = { deleted: 0 };
	const member = {
		id: "u1",
		user: { bot: authorBot, tag: "u#1" },
		roles: { cache: new Map(Object.keys(memberRoles).map((k) => [k, {}])) },
		timeout: async () => {},
		kick: async () => {},
		ban: async () => {},
		send: async () => ({}),
	};
	const message = {
		id: "m1",
		guildId: "g1",
		author: { id: "u1", tag: "u#1", bot: authorBot },
		channel: { id: channelId },
		member,
		delete: async () => {
			calls.deleted++;
			return true;
		},
		guild: {
			id: "g1",
			name: "G",
			members: { fetch: async () => member },
			channels: { cache: new Map(), fetch: async () => null },
		},
	};
	const client = { user: { id: "bot" }, db: { prisma: null } };
	return { client, message, member, calls };
}

test("warn action deletes the message and records a case", async () => {
	honeypot.invalidateGuild("g1");
	const prisma = prismaMock({ channels: [cfg({ action: "warn" })] });
	const scenario = makeScenario();
	scenario.client.db.prisma = prisma;
	const res = await honeypot.handleMessage(scenario.client, scenario.message);
	assert.equal(res.handled, true);
	assert.equal(scenario.calls.deleted, 1);
	assert.equal(prisma.created.length, 1);
	assert.equal(prisma.created[0].type, "warn");
});

test("timeout action applies the configured duration", async () => {
	honeypot.invalidateGuild("g1");
	const prisma = prismaMock({
		channels: [cfg({ action: "timeout", timeoutSeconds: 120 })],
	});
	let timeoutMs = null;
	const scenario = makeScenario();
	scenario.member.timeout = async (ms) => {
		timeoutMs = ms;
	};
	scenario.client.db.prisma = prisma;
	const res = await honeypot.handleMessage(scenario.client, scenario.message);
	assert.equal(res.handled, true);
	assert.equal(timeoutMs, 120000);
	assert.equal(prisma.created[0].type, "timeout");
	assert.equal(prisma.created[0].duration, 120);
});

test("role exemption skips punishment and deletion", async () => {
	honeypot.invalidateGuild("g1");
	const prisma = prismaMock({
		channels: [cfg()],
		exemptions: [{ targetType: "role", targetId: "r1" }],
	});
	const scenario = makeScenario({ memberRoles: { r1: {} } });
	scenario.client.db.prisma = prisma;
	const res = await honeypot.handleMessage(scenario.client, scenario.message);
	assert.equal(res.handled, false);
	assert.equal(res.exempt, true);
	assert.equal(scenario.calls.deleted, 0);
	assert.equal(prisma.created.length, 0);
});

test("user exemption skips punishment", async () => {
	honeypot.invalidateGuild("g1");
	const prisma = prismaMock({
		channels: [cfg()],
		exemptions: [{ targetType: "user", targetId: "u1" }],
	});
	const scenario = makeScenario();
	scenario.client.db.prisma = prisma;
	const res = await honeypot.handleMessage(scenario.client, scenario.message);
	assert.equal(res.exempt, true);
	assert.equal(prisma.created.length, 0);
});

test("disabled honeypot is ignored", async () => {
	honeypot.invalidateGuild("g1");
	const prisma = prismaMock({ channels: [cfg({ enabled: false })] });
	const scenario = makeScenario();
	scenario.client.db.prisma = prisma;
	const res = await honeypot.handleMessage(scenario.client, scenario.message);
	assert.equal(res.handled, false);
	assert.equal(scenario.calls.deleted, 0);
});

test("channel without a honeypot is ignored", async () => {
	honeypot.invalidateGuild("g1");
	const prisma = prismaMock({ channels: [cfg({ channelId: "other" })] });
	const scenario = makeScenario({ channelId: "h1" });
	scenario.client.db.prisma = prisma;
	const res = await honeypot.handleMessage(scenario.client, scenario.message);
	assert.equal(res.handled, false);
	assert.equal(scenario.calls.deleted, 0);
});

test("normalizeAction falls back to warn and accepts known actions", () => {
	assert.equal(honeypot.normalizeAction("JAIL"), "jail");
	assert.equal(honeypot.normalizeAction("hardban"), "hardban");
	assert.equal(honeypot.normalizeAction("nonsense"), "warn");
	assert.ok(honeypot.ACTIONS.includes("softban"));
});

// ---- route tests ----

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

function routePrisma(capture) {
	return {
		honeypotChannel: {
			upsert: async (args) => {
				capture.push(args);
				return { id: "c1", ...args.create };
			},
			findUnique: async () => null,
			update: async (args) => ({ id: "c1", ...args.data }),
			deleteMany: async () => ({ count: 1 }),
		},
		honeypotExemption: {
			upsert: async (args) => {
				capture.push(args);
				return { id: "e1", ...args.create };
			},
			deleteMany: async () => ({ count: 1 }),
		},
	};
}

test("route save normalizes punishment into action", async () => {
	const captured = [];
	const route = loadRoute("routes/api/data/guild-honeypot.js", routePrisma(captured));
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "g1",
			action: "save",
			channelId: "100000000000000001",
			punishment: "jail",
			timeoutSeconds: 99,
		}),
		res,
	);
	assert.equal(res.body.ok, true);
	assert.equal(captured[0].create.action, "jail");
	assert.equal(captured[0].create.timeoutSeconds, 99);
});

test("route save maps an unknown punishment to warn", async () => {
	const captured = [];
	const route = loadRoute("routes/api/data/guild-honeypot.js", routePrisma(captured));
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "g1",
			action: "save",
			channelId: "100000000000000001",
			punishment: "bogus",
		}),
		res,
	);
	assert.equal(captured[0].create.action, "warn");
});

test("route save rejects an invalid channel id", async () => {
	const captured = [];
	const route = loadRoute("routes/api/data/guild-honeypot.js", routePrisma(captured));
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", action: "save", channelId: "notachannel" }),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.equal(captured.length, 0);
});

test("route exempt-add stores a role exemption", async () => {
	const captured = [];
	const route = loadRoute("routes/api/data/guild-honeypot.js", routePrisma(captured));
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "g1",
			action: "exempt-add",
			targetType: "role",
			targetId: "100000000000000002",
		}),
		res,
	);
	assert.equal(res.body.ok, true);
	assert.equal(captured[0].create.targetType, "role");
	assert.equal(captured[0].create.targetId, "100000000000000002");
});

test("route rejects an unknown action", async () => {
	const captured = [];
	const route = loadRoute("routes/api/data/guild-honeypot.js", routePrisma(captured));
	const res = makeRes();
	await route.handler(makeReq({ guildId: "g1", action: "nonsense" }), res);
	assert.equal(res.statusCode, 400);
});
