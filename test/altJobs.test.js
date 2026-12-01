const test = require("node:test");
const assert = require("node:assert/strict");

const jobs = require("../lib/alt/jobs");

test("claimNext atomically claims a pending job", async () => {
	let current = {
		id: "job-1",
		type: "ban_scan",
		status: "pending",
		attempts: 0,
		maxAttempts: 5,
	};
	const prisma = {
		altJob: {
			findFirst: async () => (current.status === "pending" ? current : null),
			updateMany: async ({ where, data }) => {
				if (where.id !== current.id || where.status !== current.status) {
					return { count: 0 };
				}
				current = { ...current, ...data };
				return { count: 1 };
			},
		},
	};
	const claimed = await jobs.claimNext(prisma);
	assert.equal(claimed.id, "job-1");
	assert.equal(claimed.status, "running");
	assert.equal(claimed.attempts, 1);
	const second = await jobs.claimNext(prisma);
	assert.equal(second, null);
});

test("fail schedules a retry and stops at max attempts", async () => {
	const updates = [];
	const prisma = {
		altJob: {
			update: async (args) => {
				updates.push(args);
				return args.data;
			},
		},
	};
	await jobs.fail(prisma, { id: "job-2", attempts: 1, maxAttempts: 3 }, new Error("boom"));
	assert.equal(updates[0].data.status, "pending");
	assert.ok(updates[0].data.runAt > new Date());
	await jobs.fail(prisma, { id: "job-2", attempts: 3, maxAttempts: 3 }, new Error("boom"));
	assert.equal(updates[1].data.status, "failed");
});

test("reapStale returns running jobs to pending", async () => {
	let args;
	const prisma = {
		altJob: {
			updateMany: async (input) => {
				args = input;
				return { count: 2 };
			},
		},
	};
	const result = await jobs.reapStale(prisma, 1000);
	assert.equal(result.count, 2);
	assert.equal(args.where.status, "running");
	assert.equal(args.data.status, "pending");
});

test("enqueue dedupes a duplicate job key", async () => {
	const prisma = {
		altJob: {
			create: async () => {
				const err = new Error("duplicate");
				err.code = "P2002";
				throw err;
			},
		},
	};
	const result = await jobs.enqueue(prisma, {
		type: "ban_scan",
		dedupeKey: "same",
	});
	assert.equal(result, null);
});