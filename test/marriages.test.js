const test = require("node:test");
const assert = require("node:assert/strict");

function createFakePrisma() {
	let nextId = 1;
	const state = {
		settings: new Map(),
		marriages: [],
	};

	function matches(row, where) {
		if (where.scope !== undefined && row.scope !== where.scope) {
			return false;
		}
		if (where.scopeId !== undefined && row.scopeId !== where.scopeId) {
			return false;
		}
		if (where.OR) {
			return where.OR.some((part) =>
				Object.entries(part).every(
					([key, value]) => row[key] === value,
				),
			);
		}
		return true;
	}

	const marriage = {
		async findMany({ where, orderBy }) {
			let rows = state.marriages.filter((row) => matches(row, where));
			const orders = Array.isArray(orderBy) ? orderBy : [orderBy];
			rows = rows.slice().sort((a, b) => {
				for (const order of orders) {
					for (const [field, direction] of Object.entries(order)) {
						const left = a[field]?.getTime?.() ?? a[field] ?? 0;
						const right = b[field]?.getTime?.() ?? b[field] ?? 0;
						if (left === right) continue;
						return (left < right ? -1 : 1) *
							(direction === "desc" ? -1 : 1);
					}
				}
				return 0;
			});
			return rows.map((row) => ({ ...row }));
		},

		async findUnique({ where }) {
			const key = where.scope_scopeId_user1Id_user2Id;
			const row = state.marriages.find(
				(candidate) =>
					candidate.scope === key.scope &&
					candidate.scopeId === key.scopeId &&
					candidate.user1Id === key.user1Id &&
					candidate.user2Id === key.user2Id,
			);
			return row ? { ...row } : null;
		},

		async count({ where }) {
			return state.marriages.filter((row) => matches(row, where)).length;
		},

		async create({ data }) {
			const duplicate = state.marriages.some(
				(row) =>
					row.scope === data.scope &&
					row.scopeId === data.scopeId &&
					row.user1Id === data.user1Id &&
					row.user2Id === data.user2Id,
			);
			if (duplicate) {
				const err = new Error("Unique constraint failed");
				err.code = "P2002";
				throw err;
			}
			const row = {
				id: `marriage-${nextId++}`,
				createdAt: new Date(),
				...data,
			};
			state.marriages.push(row);
			return { ...row };
		},

		async delete({ where }) {
			const index = state.marriages.findIndex(
				(row) => row.id === where.id,
			);
			if (index === -1) return null;
			return state.marriages.splice(index, 1)[0];
		},
	};

	const guildMarriageSettings = {
		async findUnique({ where }) {
			const row = state.settings.get(where.guildId);
			return row ? { ...row } : null;
		},

		async upsert({ where, update, create }) {
			const existing = state.settings.get(where.guildId);
			if (existing) {
				const row = { ...existing, ...update, updatedAt: new Date() };
				state.settings.set(where.guildId, row);
				return { ...row };
			}
			const row = {
				...create,
				createdAt: new Date(),
				updatedAt: new Date(),
			};
			state.settings.set(where.guildId, row);
			return { ...row };
		},
	};

	const fake = {
		guildMarriageSettings,
		marriage,
		async $transaction(callback) {
			const snapshot = {
				settings: new Map(state.settings),
				marriages: state.marriages.slice(),
			};
			try {
				return await callback(fake);
			} catch (err) {
				state.settings = snapshot.settings;
				state.marriages = snapshot.marriages;
				throw err;
			}
		},
		state,
	};

	return fake;
}

let fake = createFakePrisma();

const dbPath = require.resolve("../db");
require.cache[dbPath] = {
	id: dbPath,
	filename: dbPath,
	loaded: true,
	exports: { prisma: fake },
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
const { normalizeConfig } = require("../lib/marriageSettings");

function reset() {
	fake = createFakePrisma();
	require.cache[dbPath].exports.prisma = fake;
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

test("marriages are stored in the Marriage table with canonical pair ordering", async () => {
	reset();
	assert.deepEqual(await getSettings("g1"), { scope: "global", limit: 1 });

	const result = await addMarriage("z-user", "a-user", "g1");
	assert.equal(result.ok, true);
	assert.equal(result.scope, "global");
	assert.equal(fake.state.marriages.length, 1);

	const [row] = fake.state.marriages;
	assert.equal(row.scope, "global");
	assert.equal(row.scopeId, "global");
	assert.equal(row.user1Id, "a-user");
	assert.equal(row.user2Id, "z-user");
	assert.ok(row.since instanceof Date);

	assert.deepEqual(await getMarriages("a-user", "g1"), [
		{ spouseId: "z-user", since: row.since.toISOString() },
	]);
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

test("duplicate proposals are rejected without adding another row", async () => {
	reset();
	assert.equal((await addMarriage("u1", "u2", "g1")).ok, true);

	const duplicate = await addMarriage("u2", "u1", "g1");
	assert.equal(duplicate.ok, false);
	assert.equal(duplicate.alreadyMarried, true);
	assert.equal(fake.state.marriages.length, 1);
});

test("switching scope keeps separate global and server marriage rows", async () => {
	reset();
	assert.equal((await addMarriage("u1", "u2", "g1")).ok, true);
	await updateSettings("g1", { scope: "server" });
	assert.equal((await addMarriage("u1", "u2", "g1")).ok, true);

	assert.equal(fake.state.marriages.length, 2);
	assert.equal((await getMarriages("u1", "g1")).length, 1);

	await updateSettings("g1", { scope: "global" });
	assert.equal((await getMarriages("u1", "g1")).length, 1);
	assert.equal(fake.state.marriages.length, 2);
});
