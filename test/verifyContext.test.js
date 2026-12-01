const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const ALT_PATH = require.resolve(path.join(ROOT, "lib", "altGuard.js"));
const ROUTE_PATH = require.resolve(path.join(ROOT, "routes", "api", "verify-context.js"));
const { createToken } = require(path.join(ROOT, "lib", "verifyToken.js"));
const altGuard = require(ALT_PATH);

const GUILD = "123456789012345678";
const USER = "987654321098765432";
const ROLE = "111111111111111111";

process.env.ALTGUARD_GLOBAL_HASH_SECRET_V1 = "test-global-hash-secret";
process.env.ALTGUARD_GLOBAL_HASH_VERSION = "v1";

function loadRoute(prisma, client) {
	const oldDb = require.cache[DB_PATH];
	const oldRoute = require.cache[ROUTE_PATH];
	require.cache[DB_PATH] = {
		id: DB_PATH,
		filename: DB_PATH,
		loaded: true,
		exports: { prisma },
	};
	delete require.cache[ROUTE_PATH];
	const route = require(ROUTE_PATH);
	if (oldDb) require.cache[DB_PATH] = oldDb;
	else delete require.cache[DB_PATH];
	if (oldRoute) require.cache[ROUTE_PATH] = oldRoute;
	else delete require.cache[ROUTE_PATH];
	const wrapped = {
		handler: (req, res) => {
			req.app = { locals: { client } };
			return route.handler(req, res);
		},
	};
	return wrapped;
}

function makeClient({ hasRole }) {
	const member = {
		id: USER,
		roles: { cache: new Map(hasRole ? [[ROLE, { id: ROLE }]] : []) },
	};
	return {
		guilds: {
			cache: new Map([
				[
					GUILD,
					{
						id: GUILD,
						name: "Test Guild",
						members: {
							cache: new Map([[USER, member]]),
							fetch: async () => member,
						},
					},
				],
			]),
			fetch: async () => null,
		},
	};
}

function makePrisma({ status = "verified" } = {}) {
	return {
		memberVerification: { findUnique: async () => ({ status }) },
		altDetectionConfig: { findUnique: async () => null },
		altGuardConfig: {
			findUnique: async () => ({
				guildId: GUILD,
				enabled: true,
				verificationEnabled: true,
				verifyRoleId: ROLE,
			}),
		},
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

async function context(prisma, client) {
	const route = loadRoute(prisma, client);
	const res = makeRes();
	await route.handler(
		{ query: { token: createToken(GUILD, USER) } },
		res,
	);
	return res;
}

test("verify-context reports verified only when the verified role is present", async () => {
	altGuard.invalidateGuild(GUILD);
	const missing = await context(makePrisma(), makeClient({ hasRole: false }));
	assert.equal(missing.body.ok, true);
	assert.equal(missing.body.verified, false);

	altGuard.invalidateGuild(GUILD);
	const present = await context(makePrisma(), makeClient({ hasRole: true }));
	assert.equal(present.body.verified, true);
});

test("verify-context treats an unbanned but unverified DB row as needing verification", async () => {
	altGuard.invalidateGuild(GUILD);
	const result = await context(
		makePrisma({ status: "pending" }),
		makeClient({ hasRole: false }),
	);
	assert.equal(result.body.verified, false);
});