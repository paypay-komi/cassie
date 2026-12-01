const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const ROUTE_PATH = path.join(ROOT, "routes", "api", "owner", "intelligence-data.js");

process.env.OWNER_ID = "999999999999999999";

function makePrisma(capture = {}) {
	const count = async () => 0;
	return {
		altAccount: { count },
		altRelationship: { count, findMany: async () => [] },
		altEvidence: { count },
		altDetection: {
			count,
			findMany: async () => [],
			groupBy: async () => [],
		},
		altBan: { count, findMany: async () => [], groupBy: async () => [] },
		globalIpAssociation: { count },
		altDetectionConfig: { findMany: async () => [] },
		altJob: { count },
		altAuditLog: {
			findMany: async () => [],
			create: async (args) => {
				capture.audit = args;
				return args.data;
			},
		},
	};
}

function makeRes() {
	const res = {
		statusCode: 200,
		body: null,
		headers: {},
		set(key, value) {
			res.headers[key] = value;
		},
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

function loadRoute() {
	delete require.cache[require.resolve(ROUTE_PATH)];
	const old = require.cache[require.resolve(ROUTE_PATH)];
	const route = require(ROUTE_PATH);
	if (old) require.cache[require.resolve(ROUTE_PATH)] = old;
	return route;
}

async function call(route, userId, prisma) {
	const res = makeRes();
	await route.handler(
		{
			session: { user: { id: userId } },
			app: { locals: { client: { db: { prisma }, guilds: { cache: new Map() } } } },
		},
		res,
	);
	return res;
}

test("owner intelligence requires the owner and never exposes hashes", async () => {
	const capture = {};
	const prisma = makePrisma(capture);
	const route = loadRoute();
	const owner = await call(route, process.env.OWNER_ID, prisma);
	assert.equal(owner.statusCode, 200);
	assert.equal(owner.body.ok, true);
	assert.ok(capture.audit, "expected an owner access audit entry");
	const serialized = JSON.stringify(owner.body);
	assert.ok(!/[a-f0-9]{64}/.test(serialized), "no persisted hash values");
	assert.ok(!serialized.includes("203.0.113."));

	const denied = await call(route, "111111111111111111", prisma);
	assert.equal(denied.statusCode, 403);
});

test("owner intelligence route rejects missing owner id", async () => {
	const old = process.env.OWNER_ID;
	delete process.env.OWNER_ID;
	try {
		const prisma = makePrisma();
		const route = loadRoute();
		const res = await call(route, "999999999999999999", prisma);
		assert.equal(res.statusCode, 403);
	} finally {
		process.env.OWNER_ID = old;
	}
});