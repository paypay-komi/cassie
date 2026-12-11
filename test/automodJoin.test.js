const test = require("node:test");
const assert = require("node:assert/strict");
const automodJoin = require("../lib/automodJoin");

function makePrisma() {
	const rows = new Map();
	const keyOf = (guildId, userId) => `${guildId}:${userId}`;
	return {
		_rows: rows,
		guildMemberActivity: {
			async findUnique() {
				return null;
			},
		},
		automodJoinCheck: {
			async upsert({ where, create, update }) {
				const key = keyOf(where.guildId_userId.guildId, where.guildId_userId.userId);
				const existing = rows.get(key);
				const row = {
					id: existing?.id || "job1",
					...create,
					...update,
					status: update?.status || create?.status || "pending",
				};
				rows.set(key, row);
				return row;
			},
			async updateMany({ where, data }) {
				let count = 0;
				for (const row of rows.values()) {
					if (where.id && row.id !== where.id) continue;
					if (where.guildId && row.guildId !== where.guildId) continue;
					if (where.userId && row.userId !== where.userId) continue;
					if (where.status) {
						if (typeof where.status === "string" && row.status !== where.status) {
							continue;
						}
						if (where.status.in && !where.status.in.includes(row.status)) {
							continue;
						}
					}
					if (where.dueAt?.lte && new Date(row.dueAt) > where.dueAt.lte) {
						continue;
					}
					Object.assign(row, data);
					count++;
				}
				return { count };
			},
			async findMany({ where }) {
				return [...rows.values()].filter((row) => {
					if (where.status && row.status !== where.status) return false;
					if (where.dueAt?.lte && new Date(row.dueAt) > where.dueAt.lte) {
						return false;
					}
					return true;
				});
			},
			async update({ where, data }) {
				const row = [...rows.values()].find((entry) => entry.id === where.id);
				if (!row) throw new Error("not found");
				Object.assign(row, data);
				return row;
			},
			async findUnique({ where }) {
				return [...rows.values()].find((entry) => entry.id === where.id) || null;
			},
		},
	};
}

test("queueNoMessageCheck stores a durable due date", async () => {
	const prisma = makePrisma();
	const joinedAt = new Date("2026-01-01T00:00:00Z");
	const row = await automodJoin.queueNoMessageCheck(prisma, {
		guildId: "g1",
		userId: "u1",
		joinedAt,
		filter: { window: 3600 },
	});
	assert.equal(row.status, "pending");
	assert.equal(
		new Date(row.dueAt).getTime(),
		joinedAt.getTime() + 3600 * 1000,
	);
});

test("claimDue claims only due rows and markMessage cancels them", async () => {
	const prisma = makePrisma();
	const row = await automodJoin.queueNoMessageCheck(prisma, {
		guildId: "g1",
		userId: "u1",
		joinedAt: new Date(),
		filter: { window: 60 },
	});
	assert.deepEqual(await automodJoin.claimDue(prisma), []);

	row.dueAt = new Date(Date.now() - 1000);
	const claimed = await automodJoin.claimDue(prisma);
	assert.equal(claimed.length, 1);
	assert.equal(claimed[0].status, "running");

	await automodJoin.markMessage(prisma, "g1", "u1");
	assert.equal(row.status, "done");
	assert.ok(row.messageAt);
});
