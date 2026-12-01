// Coverage for birthday parsing/rendering helpers and the config route.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const birthday = require("../lib/birthday");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const GUARD_PATH = require.resolve(path.join(ROOT, "lib", "guildGuard.js"));

function loadRoute(relativePath, prisma) {
	const routePath = require.resolve(path.join(ROOT, relativePath));
	const oldDb = require.cache[DB_PATH];
	const oldGuard = require.cache[GUARD_PATH];
	const oldRoute = require.cache[routePath];
	require.cache[DB_PATH] = { id: DB_PATH, filename: DB_PATH, loaded: true, exports: { prisma } };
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
	return { session: { user: { id: "u" } }, body, app: { locals: { client: {} } }, query: {} };
}
function makeRes() {
	const res = { statusCode: 200, body: null, status(c) { res.statusCode = c; return res; }, json(b) { res.body = b; return res; } };
	return res;
}

test("parseBirthday accepts common formats", () => {
	assert.deepEqual(birthday.parseBirthday("04/27"), { month: 4, day: 27 });
	assert.deepEqual(birthday.parseBirthday("4-27"), { month: 4, day: 27 });
	assert.deepEqual(birthday.parseBirthday("4 27"), { month: 4, day: 27 });
	assert.deepEqual(birthday.parseBirthday("April 27"), { month: 4, day: 27 });
	assert.deepEqual(birthday.parseBirthday("27 April"), { month: 4, day: 27 });
	assert.deepEqual(birthday.parseBirthday("April 27, 1995"), { month: 4, day: 27 });
	assert.deepEqual(birthday.parseBirthday("04/27/1995"), { month: 4, day: 27 });
	assert.deepEqual(birthday.parseBirthday("February 29"), { month: 2, day: 29 });
});

test("parseBirthday rejects invalid input", () => {
	assert.equal(birthday.parseBirthday("13/01"), null);
	assert.equal(birthday.parseBirthday("02/30"), null);
	assert.equal(birthday.parseBirthday(""), null);
	assert.equal(birthday.parseBirthday("hello world"), null);
	assert.equal(birthday.parseBirthday("0/5"), null);
});

test("formatBirthday and renderMessage", () => {
	assert.equal(birthday.formatBirthday(4, 27), "April 27");
	assert.equal(
		birthday.renderMessage("Hi {user} in {server}!", { user: "<@1>", server: "Test" }),
		"Hi <@1> in Test!",
	);
	assert.match(birthday.renderMessage("", { user: "x", server: "y" }), /Happy Birthday/);
});

test("localParts converts a UTC timestamp using the offset", () => {
	const base = Date.UTC(2026, 3, 27, 23, 0, 0); // Apr 27 23:00 UTC
	const local = birthday.localParts(base, 120); // +2h -> Apr 28 01:00
	assert.equal(local.month, 4);
	assert.equal(local.day, 28);
	assert.equal(local.hour, 1);
	assert.equal(local.dateStr, "2026-04-28");
});

test("isBirthdayToday matches in the member's timezone", () => {
	const base = Date.UTC(2026, 3, 27, 23, 0, 0);
	assert.equal(birthday.isBirthdayToday({ month: 4, day: 27 }, base, 0), true);
	assert.equal(birthday.isBirthdayToday({ month: 4, day: 28 }, base, 120), true);
	assert.equal(birthday.isBirthdayToday({ month: 4, day: 27 }, base, 120), false);
});

test("guild-birthday-update clamps hour and validates channel", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-birthday-update.js", {
		birthdayConfig: {
			upsert: async (args) => {
				captured = args;
				return { guildId: "g1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "g1", config: { hour: 99, channelId: "100000000000000001", ping: false } }),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.hour, 23);
	assert.equal(captured.create.channelId, "100000000000000001");
	assert.equal(captured.create.ping, false);
});

test("guild-birthday-update rejects an invalid channel", async () => {
	const route = loadRoute("routes/api/data/guild-birthday-update.js", {
		birthdayConfig: { upsert: async () => ({}) },
	});
	const res = makeRes();
	await route.handler(makeReq({ guildId: "g1", config: { channelId: "nope" } }), res);
	assert.equal(res.statusCode, 400);
});
