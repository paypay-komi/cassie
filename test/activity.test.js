const test = require("node:test");
const assert = require("node:assert/strict");
const activity = require("../lib/activity");

function mockPrisma({
	buckets = [],
	members = [],
	voiceMembers = [],
	channelRows = [],
	userChannelRows = [],
} = {}) {
	const calls = { upserts: [] };
	const record = (name) => ({
		async upsert(args) {
			calls.upserts.push({ name, args });
		},
		async findMany(args) {
			if (name === "guildActivityChannel") return channelRows;
			if (name === "guildActivityUserChannel") return userChannelRows;
			if (name === "guildMemberActivity") {
				return args?.where?.voiceSeconds ? voiceMembers : members;
			}
			return buckets;
		},
		async findUnique() {
			return null;
		},
	});
	return {
		calls,
		guildActivityHourly: record("guildActivityHourly"),
		guildActivityChannel: record("guildActivityChannel"),
		guildActivityUserChannel: record("guildActivityUserChannel"),
		guildActivityChannelHourly: record("guildActivityChannelHourly"),
		guildActivityUserHourly: record("guildActivityUserHourly"),
		guildMemberActivity: record("guildMemberActivity"),
	};
}

test("normalizeDays clamps to 1-30 and defaults to 7", () => {
	assert.equal(activity.normalizeDays(undefined), 7);
	assert.equal(activity.normalizeDays(0), 1);
	assert.equal(activity.normalizeDays(100), 30);
	assert.equal(activity.normalizeDays(14), 14);
});

test("dayKey uses a UTC day boundary", () => {
	assert.equal(
		activity.dayKey(new Date("2026-11-19T23:59:00Z")),
		"2026-11-19",
	);
	assert.equal(
		activity.dayKey(new Date("2026-11-20T00:01:00Z")),
		"2026-11-20",
	);
});

test("recordMessageActivity increments hourly and channel buckets", async () => {
	const prisma = mockPrisma();
	await activity.recordMessageActivity(
		prisma,
		"guild-1",
		"channel-1",
		new Date("2026-11-19T14:30:00Z"),
	);

	const hourly = prisma.calls.upserts.find(
		(call) => call.name === "guildActivityHourly",
	).args;
	assert.equal(hourly.where.guildId_day_hour.hour, 14);
	assert.equal(hourly.update.messages.increment, 1);

	const channel = prisma.calls.upserts.find(
		(call) => call.name === "guildActivityChannel",
	).args;
	assert.equal(channel.where.guildId_channelId.channelId, "channel-1");
});

test("recordMessageForUser also increments the user-per-channel bucket", async () => {
	const prisma = mockPrisma();
	await activity.recordMessageForUser(
		prisma,
		"guild-1",
		"user-1",
		"channel-1",
		new Date("2026-11-19T14:30:00Z"),
	);

	const userChannel = prisma.calls.upserts.find(
		(call) => call.name === "guildActivityUserChannel",
	).args;
	assert.equal(userChannel.where.guildId_userId_channelId.userId, "user-1");
	assert.equal(userChannel.update.messages.increment, 1);
});

test("recordVoiceActivity adds seconds to hourly, channel, and user-channel buckets", async () => {
	const prisma = mockPrisma();
	await activity.recordVoiceActivity(
		prisma,
		"guild-1",
		"user-1",
		"channel-1",
		new Date("2026-11-19T09:10:00Z"),
		3661,
	);

	const names = prisma.calls.upserts.map((call) => call.name).sort();
	assert.deepEqual(names, [
		"guildActivityChannel",
		"guildActivityChannelHourly",
		"guildActivityHourly",
		"guildActivityUserChannel",
		"guildActivityUserHourly",
	]);
	const hourly = prisma.calls.upserts.find(
		(call) => call.name === "guildActivityHourly",
	).args;
	assert.equal(hourly.where.guildId_day_hour.hour, 9);
	assert.equal(hourly.update.voiceSeconds.increment, 3661);
});

test("getActivitySummary aggregates buckets and top members", async () => {
	const today = activity.startOfUtcDay(new Date());
	const prisma = mockPrisma({
		buckets: [
			{ day: today, hour: 10, messages: 5, voiceSeconds: 600 },
			{ day: today, hour: 11, messages: 2, voiceSeconds: 0 },
		],
		members: [
			{ userId: "u1", messageCount: 5, voiceSeconds: 600 },
			{ userId: "u2", messageCount: 2, voiceSeconds: 0 },
		],
		voiceMembers: [{ userId: "u1", messageCount: 5, voiceSeconds: 600 }],
	});

	const summary = await activity.getActivitySummary(prisma, "guild-1", 7);
	assert.equal(summary.totalMessages, 7);
	assert.equal(summary.totalVoiceSeconds, 600);
	assert.equal(summary.hourTotals[10].messages, 5);
	assert.equal(summary.hourTotals[11].messages, 2);
	assert.equal(summary.topMessages[0].userId, "u1");
	assert.equal(summary.topVoice[0].userId, "u1");
	assert.equal(summary.rows.length, 7);
});

test("getChannelBreakdown returns ranked channel rows", async () => {
	const prisma = mockPrisma({
		channelRows: [
			{ channelId: "c1", messages: 10, voiceSeconds: 0 },
			{ channelId: "c2", messages: 0, voiceSeconds: 0 },
		],
	});
	const rows = await activity.getChannelBreakdown(prisma, "guild-1", {
		kind: "messages",
	});
	assert.deepEqual(rows, [
		{ channelId: "c1", messages: 10, voiceSeconds: 0 },
	]);
});

test("getUserBreakdown returns ranked member rows for a channel", async () => {
	const prisma = mockPrisma({
		userChannelRows: [
			{ userId: "u1", channelId: "c1", messages: 4, voiceSeconds: 0 },
			{ userId: "u2", channelId: "c1", messages: 0, voiceSeconds: 0 },
		],
	});
	const rows = await activity.getUserBreakdown(prisma, "guild-1", {
		channelId: "c1",
		kind: "messages",
	});
	assert.deepEqual(rows, [
		{ userId: "u1", messages: 4, voiceSeconds: 0 },
	]);
});

test("getActivitySeries returns a continuous hourly timeline", async () => {
	const now = new Date();
	const day = activity.startOfUtcDay(now);
	const prisma = mockPrisma({
		buckets: [{ day, hour: now.getUTCHours(), messages: 3, voiceSeconds: 120 }],
	});
	const series = await activity.getActivitySeries(prisma, "guild-1", {
		range: "24h",
	});
	assert.equal(series.granularity, "hour");
	assert.equal(series.points.length, 25);
	const last = series.points[series.points.length - 1];
	assert.equal(last.messages >= 0, true);
	assert.ok(series.points.some((point) => point.messages === 3));
});

test("getActivitySeries uses daily buckets for 30d", async () => {
	const prisma = mockPrisma({ buckets: [] });
	const series = await activity.getActivitySeries(prisma, "guild-1", {
		range: "30d",
	});
	assert.equal(series.granularity, "day");
	assert.equal(series.points.length, 31);
});

test("bar renders proportional blocks", () => {
	assert.equal(activity.bar(0, 10), "");
	assert.equal(activity.bar(10, 10, 5), "\u2588\u2588\u2588\u2588\u2588");
	assert.equal(activity.bar(5, 10, 4), "\u2588\u2588");
});

test("formatDuration renders hours, minutes, and seconds", () => {
	assert.equal(activity.formatDuration(45), "45s");
	assert.equal(activity.formatDuration(125), "2m");
	assert.equal(activity.formatDuration(3725), "1h 2m");
});
