const test = require("node:test");
const assert = require("node:assert/strict");
const { getSiteStats } = require("../lib/siteStats");

function makeClient() {
	return {
		db: {
			prisma: {
				async $queryRaw() {
					return [{ count: 3 }];
				},
				guildMemberActivity: {
					async aggregate() {
						return { _sum: { messageCount: 100 } };
					},
				},
				webVisit: {
					async count() {
						return 200;
					},
				},
				globalStats: {
					async findUnique() {
						return { events: 300n };
					},
				},
				automodFilter: {
					async count() {
						return 22;
					},
				},
				moderationCase: {
					async count() {
						return 61;
					},
				},
				ticket: {
					async count() {
						return 4;
					},
				},
				idea: {
					async aggregate() {
						return {
							_min: {
								createdAt: new Date("2026-06-22T20:51:49.064Z"),
							},
						};
					},
					async count() {
						return 28;
					},
				},
				globalCommandStats: {
					async findMany() {
						return [
							{ commandName: "say", count: 4000 },
							{ commandName: "chat", count: 1000 },
							{ commandName: "games.trivia", count: 200 },
							{ commandName: "idea.create", count: 5 },
						];
					},
				},
			},
			stats: {
				async getTotalExecutions() {
					return 10;
				},
				async getTotalUsers() {
					return 8;
				},
				async recordPeaks() {
					return 1;
				},
			},
		},
		guilds: {
			cache: {
				size: 2,
				reduce(fn, init) {
					return [{ memberCount: 10 }, { memberCount: 5 }].reduce(
						fn,
						init,
					);
				},
			},
		},
		channels: { cache: { size: 20 } },
	};
}

test("siteStats aggregates landing counters", async () => {
	const stats = await getSiteStats(makeClient(), { fresh: true });
	assert.equal(stats.ok, true);
	assert.equal(stats.guilds, 2);
	assert.equal(stats.members, 15);
	assert.equal(stats.channels, 20);
	assert.equal(stats.commands, 10);
	assert.equal(stats.users, 8);
	assert.equal(stats.messages, 100);
	assert.equal(stats.visits, 200);
	assert.equal(stats.events, 300);
	assert.equal(stats.automodRoles, 3);
	assert.equal(stats.automodFilters, 22);
	assert.equal(stats.moderationCases, 61);
	assert.equal(stats.tickets, 4);
	assert.equal(stats.commandsToday, 3);
	assert.equal(stats.messagesToday, 3);
	assert.equal(stats.uniqueMembers, 3);
	assert.equal(stats.returningUsers, 3);
	assert.equal(stats.mostUsedCommand, "c.say");
	assert.equal(stats.mostPopularFeature, "AI Chat");
	assert.equal(stats.gamesPlayed, 200);
	assert.equal(stats.ideasSubmitted, 28);
	assert.equal(stats.peakServers, 2);
	assert.equal(stats.peakMembers, 15);
	assert.ok(stats.daysOnline > 0);
	assert.ok(Number.isFinite(stats.commandsPerDay));
});

test("siteStats keeps live client counts out of the DB cache", async () => {
	const emptyClient = {
		...makeClient(),
		guilds: { cache: { size: 0, reduce: () => 0 } },
		channels: { cache: { size: 0 } },
		isReady: () => false,
	};
	const duringStartup = await getSiteStats(emptyClient, { fresh: true });
	assert.equal(duringStartup.guilds, 2);
	assert.equal(duringStartup.members, 15);
	assert.equal(duringStartup.channels, 20);

	const liveClient = {
		...makeClient(),
		guilds: {
			cache: {
				size: 3,
				reduce(fn, init) {
					return [{ memberCount: 20 }, { memberCount: 10 }].reduce(
						fn,
						init,
					);
				},
			},
		},
		channels: { cache: { size: 30 } },
		isReady: () => true,
	};
	const live = await getSiteStats(liveClient);
	assert.equal(live.guilds, 3);
	assert.equal(live.members, 30);
	assert.equal(live.channels, 30);
});
