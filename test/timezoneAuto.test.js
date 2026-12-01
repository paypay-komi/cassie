// Auto-set timezone: signed token + public save route.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const TOKEN_PATH = require.resolve(path.join(ROOT, "lib", "timezoneToken.js"));

const { createToken, verifyToken, buildTimezoneLink } = require(TOKEN_PATH);

test("token round-trips a valid user id", () => {
	const token = createToken("123456789012345678");
	const verified = verifyToken(token);
	assert.ok(verified);
	assert.equal(verified.userId, "123456789012345678");
});

test("tampered token is rejected", () => {
	const token = createToken("123456789012345678");
	const parts = token.split(".");
	const tampered = `${parts[0]}.${parts[1]}.${"0".repeat(parts[2].length)}`;
	assert.equal(verifyToken(tampered), null);
});

test("expired token is rejected", () => {
	const token = createToken("123456789012345678", -1000);
	assert.equal(verifyToken(token), null);
});

test("garbage token is rejected", () => {
	assert.equal(verifyToken(""), null);
	assert.equal(verifyToken("nope"), null);
	assert.equal(verifyToken(undefined), null);
});

test("buildTimezoneLink builds a signed link or empty when unconfigured", () => {
	const old = process.env.BASE_URL;
	try {
		delete process.env.BASE_URL;
		assert.equal(buildTimezoneLink("123456789012345678"), "");

		process.env.BASE_URL = "https://example.test/";
		const link = buildTimezoneLink("123456789012345678", "Click me");
		assert.match(link, /^\[Click me\]\(https:\/\/example\.test\/timezone\?token=/);
		const token = link.slice(link.indexOf("token=") + "token=".length, -1);
		const verified = verifyToken(token);
		assert.ok(verified);
		assert.equal(verified.userId, "123456789012345678");
	} finally {
		if (old === undefined) delete process.env.BASE_URL;
		else process.env.BASE_URL = old;
	}
});

function loadRoute(relativePath, prisma) {
	const routePath = require.resolve(path.join(ROOT, relativePath));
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
	return { body, session: {}, app: { locals: { client: {} } }, query: {} };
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

function prismaMock(capture) {
	return {
		userTimezone: {
			upsert: async (args) => {
				capture.push(args);
				return { userId: args.where.userId, ...args.create };
			},
		},
	};
}

test("route saves a valid timezone for the token's user", async () => {
	const captured = [];
	const route = loadRoute("routes/api/timezone-auto.js", prismaMock(captured));
	const res = makeRes();
	const token = createToken("123456789012345678");
	await route.handler(
		makeReq({ token, timeZone: "Europe/London", timeFormat: "24H" }),
		res,
	);
	assert.equal(res.body.ok, true);
	assert.equal(res.body.timeZone, "Europe/London");
	assert.equal(res.body.timeFormat, "24H");
	assert.equal(captured[0].update.timeZoneString, "Europe/London");
	assert.equal(captured[0].update.minsOffset, 0);
	assert.equal(captured[0].update.timeFormat, "24H");
});

test("route defaults the time format to 12H when omitted", async () => {
	const captured = [];
	const route = loadRoute("routes/api/timezone-auto.js", prismaMock(captured));
	const res = makeRes();
	const token = createToken("123456789012345678");
	await route.handler(makeReq({ token, timeZone: "Europe/London" }), res);
	assert.equal(res.body.ok, true);
	assert.equal(res.body.timeFormat, "12H");
	assert.equal(captured[0].update.timeFormat, "12H");
});

test("route rejects an invalid time format", async () => {
	const captured = [];
	const route = loadRoute("routes/api/timezone-auto.js", prismaMock(captured));
	const res = makeRes();
	const token = createToken("123456789012345678");
	await route.handler(
		makeReq({ token, timeZone: "Europe/London", timeFormat: "13H" }),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.equal(captured.length, 0);
});

test("route rejects an invalid token", async () => {
	const captured = [];
	const route = loadRoute("routes/api/timezone-auto.js", prismaMock(captured));
	const res = makeRes();
	await route.handler(makeReq({ token: "bad", timeZone: "Europe/London" }), res);
	assert.equal(res.statusCode, 401);
	assert.equal(captured.length, 0);
});

test("route rejects an unknown timezone", async () => {
	const captured = [];
	const route = loadRoute("routes/api/timezone-auto.js", prismaMock(captured));
	const res = makeRes();
	const token = createToken("123456789012345678");
	await route.handler(makeReq({ token, timeZone: "Not/AZone" }), res);
	assert.equal(res.statusCode, 400);
	assert.equal(captured.length, 0);
});
