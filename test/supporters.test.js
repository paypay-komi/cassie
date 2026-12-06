const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(
	path.dirname(require.resolve("./automod.test.js")),
	"..",
);
const PRISMA_PATH = require.resolve(path.join(ROOT, "prisma", "client.js"));
const LIB_PATH = require.resolve(path.join(ROOT, "lib", "supporters.js"));

function loadLib(prisma) {
	const oldPrisma = require.cache[PRISMA_PATH];
	const oldLib = require.cache[LIB_PATH];
	require.cache[PRISMA_PATH] = {
		id: PRISMA_PATH,
		filename: PRISMA_PATH,
		loaded: true,
		exports: prisma,
	};
	delete require.cache[LIB_PATH];
	const lib = require(LIB_PATH);
	if (oldPrisma) require.cache[PRISMA_PATH] = oldPrisma;
	else delete require.cache[PRISMA_PATH];
	if (oldLib) require.cache[LIB_PATH] = oldLib;
	else delete require.cache[LIB_PATH];
	return lib;
}

function mockPrisma(initial = []) {
	const rows = new Map(initial.map((row) => [row.userId, { ...row }]));

	function matches(row, where = {}) {
		return (
			where.hidden === undefined || row.hidden === where.hidden
		);
	}

	return {
		rows,
		supporter: {
			async findUnique({ where }) {
				return rows.get(where.userId)
					? { ...rows.get(where.userId) }
					: null;
			},
			async create({ data }) {
				const row = {
					createdAt: new Date(),
					updatedAt: new Date(),
					hidden: false,
					currency: "usd",
					source: "discord_sku",
					tier: "supporter",
					purchases: 0,
					totalCents: 0,
					...data,
				};
				rows.set(row.userId, row);
				return { ...row };
			},
			async update({ where, data }) {
				const row = rows.get(where.userId);
				if (!row) throw new Error("record not found");
				for (const [key, value] of Object.entries(data)) {
					if (
						value &&
						typeof value === "object" &&
						"increment" in value
					) {
						row[key] = (row[key] || 0) + value.increment;
					} else {
						row[key] = value;
					}
				}
				row.updatedAt = new Date();
				return { ...row };
			},
			async findMany({ where = {}, take = 100 }) {
				return [...rows.values()]
					.filter((row) => matches(row, where))
					.sort((a, b) => b.totalCents - a.totalCents)
					.slice(0, take)
					.map((row) => ({ ...row }));
			},
			async count({ where = {} }) {
				return [...rows.values()].filter((row) =>
					matches(row, where),
				).length;
			},
			async aggregate({ where = {} }) {
				const visible = [...rows.values()].filter((row) =>
					matches(row, where),
				);
				return {
					_sum: {
						totalCents: visible.reduce(
							(sum, row) => sum + row.totalCents,
							0,
						),
					},
				};
			},
			async delete({ where }) {
				const row = rows.get(where.userId);
				if (!row) throw new Error("record not found");
				rows.delete(where.userId);
				return { ...row };
			},
		},
	};
}

test("records a new supporter", async () => {
	const prisma = mockPrisma();
	const { recordSupporter } = loadLib(prisma);
	const row = await recordSupporter({
		userId: "u1",
		displayName: "Komi",
		amountCents: 99,
		tier: "supporter",
		skuId: "sku-small",
		entitlementId: "ent-1",
	});
	assert.equal(row.totalCents, 99);
	assert.equal(row.purchases, 1);
	assert.equal(row.tier, "supporter");
	assert.equal(row.displayName, "Komi");
	assert.equal(row.lastSkuId, "sku-small");
});

test("accumulates purchases and upgrades to big money", async () => {
	const prisma = mockPrisma();
	const { recordSupporter } = loadLib(prisma);
	await recordSupporter({ userId: "u1", amountCents: 99 });
	const row = await recordSupporter({
		userId: "u1",
		amountCents: 39999,
		tier: "big_money",
	});
	assert.equal(row.totalCents, 40098);
	assert.equal(row.purchases, 2);
	assert.equal(row.tier, "big_money");
});

test("keeps a supporter hidden when they donate again", async () => {
	const prisma = mockPrisma([
		{
			userId: "u1",
			displayName: null,
			avatarUrl: null,
			totalCents: 99,
			currency: "usd",
			purchases: 1,
			tier: "supporter",
			source: "discord_sku",
			lastSkuId: null,
			lastEntitlementId: null,
			hidden: true,
		},
	]);
	const { recordSupporter } = loadLib(prisma);
	const row = await recordSupporter({ userId: "u1", amountCents: 99 });
	assert.equal(row.hidden, true);
});

test("lists and totals only visible supporters", async () => {
	const prisma = mockPrisma([
		{ userId: "a", totalCents: 500, hidden: false, purchases: 1, tier: "supporter" },
		{ userId: "b", totalCents: 1000, hidden: true, purchases: 1, tier: "big_money" },
		{ userId: "c", totalCents: 100, hidden: false, purchases: 1, tier: "supporter" },
	]);
	const { listSupporters, getSupporterTotals } = loadLib(prisma);
	const rows = await listSupporters();
	assert.deepEqual(rows.map((r) => r.userId), ["a", "c"]);
	const totals = await getSupporterTotals();
	assert.equal(totals.count, 2);
	assert.equal(totals.totalCents, 600);
});

test("hides, shows, and removes supporters", async () => {
	const prisma = mockPrisma([
		{ userId: "u1", totalCents: 99, hidden: false, purchases: 1, tier: "supporter" },
	]);
	const {
		setSupporterHidden,
		removeSupporter,
		getSupporter,
	} = loadLib(prisma);
	assert.equal((await setSupporterHidden("u1", true)).hidden, true);
	assert.equal((await getSupporter("u1")).hidden, true);
	assert.equal((await setSupporterHidden("u1", false)).hidden, false);
	assert.ok(await removeSupporter("u1"));
	assert.equal(await getSupporter("u1"), null);
});
