const test = require("node:test");
const assert = require("node:assert");
const { createPrismaStore, ROW_ID } = require("../lib/spores/store");

function fakePrisma() {
	const rows = new Map();
	return {
		rows,
		guildSettingsObject: {
			findUnique: async ({ where }) => rows.get(where.id) ?? null,
			upsert: async ({ where, update, create }) => {
				rows.set(where.id, rows.has(where.id) ? { ...rows.get(where.id), ...update } : create);
			},
		},
	};
}

test("store: toggles per guild, persists under its own row, never touches guild_settings", async () => {
	const prisma = fakePrisma();
	const store = createPrismaStore(() => prisma);
	assert.deepStrictEqual(await store.getXfixChannels("G1"), []);
	assert.strictEqual(await store.toggleXfixChannel("G1", "C1"), true);
	assert.strictEqual(await store.toggleXfixChannel("G1", "C2"), true);
	assert.strictEqual(await store.toggleXfixChannel("G2", "C9"), true);
	assert.deepStrictEqual(await store.getXfixChannels("G1"), ["C1", "C2"]);
	assert.strictEqual(await store.toggleXfixChannel("G1", "C1"), false);
	assert.deepStrictEqual(await store.getXfixChannels("G1"), ["C2"]);
	assert.deepStrictEqual(await store.getXfixChannels("G2"), ["C9"]);
	assert.deepStrictEqual([...prisma.rows.keys()], [ROW_ID]);
});

test("store: a second process's writes are not clobbered (re-reads before write)", async () => {
	const prisma = fakePrisma();
	const a = createPrismaStore(() => prisma);
	const b = createPrismaStore(() => prisma);
	await a.toggleXfixChannel("G1", "C1");
	await b.toggleXfixChannel("G2", "C2");
	assert.deepStrictEqual(prisma.rows.get(ROW_ID).data.guilds, {
		G1: { xfixChannels: ["C1"] },
		G2: { xfixChannels: ["C2"] },
	});
});
