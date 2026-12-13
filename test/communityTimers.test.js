const test = require("node:test");
const assert = require("node:assert/strict");
const timers = require("../startuptasks/schedulers/communityTimers");

test("hasCommunityModels requires both giveaway and poll findMany", () => {
	assert.equal(timers.hasCommunityModels(null), false);
	assert.equal(timers.hasCommunityModels({}), false);
	assert.equal(
		timers.hasCommunityModels({ giveaway: { findMany: async () => [] } }),
		false,
	);
	assert.equal(
		timers.hasCommunityModels({
			giveaway: { findMany: async () => [] },
			poll: { findMany: async () => [] },
		}),
		true,
	);
});

test("tick does not throw when Prisma delegates are missing", async () => {
	const warns = [];
	const log = {
		warn: (msg) => warns.push(msg),
		error: () => {
			throw new Error("should not error");
		},
	};
	const state = { warnedMissingModels: false };
	await timers.tick({ db: { prisma: {} } }, log, state);
	await timers.tick({ db: { prisma: {} } }, log, state);
	assert.equal(warns.length, 1);
	assert.match(warns[0], /npm run generate/);
	assert.equal(state.warnedMissingModels, true);
});

test("tick queries due giveaways and polls when models exist", async () => {
	const calls = [];
	const prisma = {
		giveaway: {
			findMany: async (args) => {
				calls.push(["giveaway", args]);
				return [];
			},
		},
		poll: {
			findMany: async (args) => {
				calls.push(["poll", args]);
				return [];
			},
		},
	};
	await timers.tick({ db: { prisma }, guilds: { cache: { has: () => false } } }, {
		warn: () => {},
		error: () => {},
	});
	assert.equal(calls.length, 2);
	assert.equal(calls[0][0], "giveaway");
	assert.equal(calls[1][0], "poll");
});
