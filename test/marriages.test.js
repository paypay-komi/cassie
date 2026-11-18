const test = require("node:test");
const assert = require("node:assert/strict");

let userData = {};
let guildData = {};

const dbPath = require.resolve("../db");
require.cache[dbPath] = {
	id: dbPath,
	filename: dbPath,
	loaded: true,
	exports: {
		global: {
			async getUserDataObject() {
				return structuredClone(userData);
			},
			async updateUserDataObject(data) {
				userData = structuredClone(data);
			},
			async getGuildSettingsObject() {
				return structuredClone(guildData);
			},
			async updateGuildSettingsObject(data) {
				guildData = structuredClone(data);
			},
		},
	},
};

const marriagesPath = require.resolve("../lib/marriages");
delete require.cache[marriagesPath];

const {
	MAX_SERVER_LIMIT,
	addMarriage,
	getMarriages,
	getSettings,
	parseLimit,
	removeMarriage,
	updateSettings,
} = require("../lib/marriages");
const {
	countSpouses,
	normalizeConfig,
} = require("../lib/marriageSettings");

function reset() {
	userData = {};
	guildData = {};
}

test("marriage config defaults to global with a server-only limit of one", () => {
	assert.deepEqual(normalizeConfig({}), { scope: "global", limit: 1 });
	assert.deepEqual(normalizeConfig({ scope: "SERVER", limit: "3" }), {
		scope: "server",
		limit: 3,
	});
	assert.deepEqual(normalizeConfig({ scope: "invalid", limit: "bad" }), {
		scope: "global",
		limit: 1,
	});
});

test("server-only limit parser accepts whole numbers from 1 to the maximum", () => {
	assert.equal(parseLimit("1"), 1);
	assert.equal(parseLimit(String(MAX_SERVER_LIMIT)), MAX_SERVER_LIMIT);
	assert.equal(parseLimit("0"), null);
	assert.equal(parseLimit(String(MAX_SERVER_LIMIT + 1)), null);
	assert.equal(parseLimit("2.5"), null);
	assert.equal(parseLimit("nope"), null);
	assert.equal(parseLimit(""), null);
});

test("spouse counters support current and legacy record shapes", () => {
	assert.equal(
		countSpouses({ spouses: { a: { since: null }, b: { since: null } } }),
		2,
	);
	assert.equal(countSpouses({ spouseId: "a" }), 1);
	assert.equal(countSpouses(null), 0);
});

test("server-only hides global marriages and preserves records when switching back", async () => {
	reset();
	assert.deepEqual(await getSettings("g1"), { scope: "global", limit: 1 });

	const globalMarriage = await addMarriage("u1", "u2", "g1");
	assert.equal(globalMarriage.ok, true);
	assert.equal((await getMarriages("u1", "g2")).length, 1);

	await updateSettings("g1", { scope: "server" });
	assert.deepEqual(await getMarriages("u1", "g1"), []);
	assert.equal((await getMarriages("u1", "g2")).length, 1);

	assert.equal((await addMarriage("u3", "u4", "g1")).ok, true);
	await updateSettings("g1", { scope: "global" });
	assert.deepEqual(await getMarriages("u3", "g1"), []);
	assert.equal((await getMarriages("u1", "g1")).length, 1);

	await updateSettings("g1", { scope: "server" });
	assert.equal((await getMarriages("u3", "g1")).length, 1);
});

test("server-only proposals are blocked when either user reaches the limit", async () => {
	reset();
	await updateSettings("g1", { scope: "server", limit: 1 });

	assert.equal((await addMarriage("a", "b", "g1")).ok, true);

	const authorLimited = await addMarriage("a", "c", "g1");
	assert.equal(authorLimited.ok, false);
	assert.equal(authorLimited.limitReached, true);
	assert.equal(authorLimited.limitedUserId, "a");

	const targetLimited = await addMarriage("d", "b", "g1");
	assert.equal(targetLimited.ok, false);
	assert.equal(targetLimited.limitReached, true);
	assert.equal(targetLimited.limitedUserId, "b");

	await updateSettings("g1", { limit: 2 });
	assert.equal((await addMarriage("a", "c", "g1")).ok, true);
	assert.equal((await getMarriages("a", "g1")).length, 2);
});

test("global mode remains unlimited even when a server limit is stored", async () => {
	reset();
	await updateSettings("g1", { scope: "global", limit: 1 });

	assert.equal((await addMarriage("a", "b", "g1")).ok, true);
	assert.equal((await addMarriage("a", "c", "g1")).ok, true);
	assert.equal((await addMarriage("a", "d", "g1")).ok, true);
	assert.equal((await getMarriages("a", "g1")).length, 3);
});

test("local divorce does not affect hidden global marriages", async () => {
	reset();
	assert.equal((await addMarriage("u1", "u2", "g1")).ok, true);
	await updateSettings("g1", { scope: "server" });
	assert.equal((await addMarriage("u1", "u3", "g1")).ok, true);

	const removed = await removeMarriage("u1", "u3", "g1");
	assert.equal(removed.spouseId, "u3");
	assert.deepEqual(await getMarriages("u1", "g1"), []);

	await updateSettings("g1", { scope: "global" });
	const globalSpouses = await getMarriages("u1", "g1");
	assert.equal(globalSpouses.length, 1);
	assert.equal(globalSpouses[0].spouseId, "u2");
});
