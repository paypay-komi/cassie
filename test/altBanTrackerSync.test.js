const { test } = require("node:test");
const assert = require("node:assert/strict");
const banTracker = require("../lib/alt/banTracker");

test("syncDiscordBans imports missing Discord bans and skips existing", async () => {
	const created = [];
	const prisma = {
		altBan: {
			findFirst: async ({ where }) =>
				where.userId === "existing1" ? { id: "row-existing" } : null,
			create: async ({ data }) => {
				created.push(data);
				return { id: `row-${data.userId}`, ...data };
			},
			update: async ({ where, data }) => ({ id: where.id, ...data }),
		},
		altJob: {
			findUnique: async () => null,
			create: async ({ data }) => data,
		},
	};

	// jobs.enqueue uses prisma.altJob — stub via findFirst path only through recordBan.
	const guild = {
		id: "g1",
		bans: {
			fetch: async () =>
				new Map([
					[
						"existing1",
						{ user: { id: "existing1" }, reason: "old" },
					],
					["new1", { user: { id: "new1" }, reason: "raid" }],
				]),
		},
	};

	const out = await banTracker.syncDiscordBans(prisma, guild, {
		queueScans: false,
		config: { enabled: true, banChecksEnabled: true },
	});
	assert.equal(out.imported, 1);
	assert.equal(out.existing, 1);
	assert.equal(out.total, 2);
	assert.equal(created.length, 1);
	assert.equal(created[0].userId, "new1");
	assert.equal(created[0].source, "discord_sync");
});

test("syncDiscordBans returns fetch errors cleanly", async () => {
	const prisma = { altBan: { findFirst: async () => null } };
	const guild = {
		id: "g1",
		bans: {
			fetch: async () => {
				throw new Error("Missing Permissions");
			},
		},
	};
	const out = await banTracker.syncDiscordBans(prisma, guild, {});
	assert.equal(out.imported, 0);
	assert.match(out.error, /Missing Permissions/);
});
