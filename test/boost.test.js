const test = require("node:test");
const assert = require("node:assert/strict");

const { planTransition } = require("../lib/boost/state");
const {
	parseGraceDays,
	parseThresholdDays,
	formatDuration,
	tenureDays,
} = require("../lib/boost/time");
const {
	buildContext,
	extractPlaceholders,
	renderPlaceholders,
	validatePlaceholders,
} = require("../lib/boost/placeholders");
const {
	parseColor,
	renderBoostMessage,
	renderTemplatePreview,
	safeUrl,
} = require("../lib/boost/renderer");
const {
	normalizeRuleData,
	validateConfigPatch,
	validateTemplatePatch,
} = require("../lib/boost/config");

const GUILD_ID = "1530628426770288740";
const USER_ID = "111111111111111111";
const ROLE_ID = "222222222222222222";

function at(iso) {
	return new Date(iso);
}

function startState(overrides = {}) {
	return {
		guildId: GUILD_ID,
		userId: USER_ID,
		streak: 0,
		longestStreak: 0,
		totalBoosts: 0,
		isBoosting: false,
		currentPeriodStart: null,
		observedSince: null,
		lastPremiumSince: null,
		inactiveSince: null,
		graceUntil: null,
		carriedTenureSeconds: 0,
		streakKey: null,
		...overrides,
	};
}

test("new boost starts verified tenure at observation time", () => {
	const result = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state: null,
		premiumSince: at("2026-01-01T00:00:00.000Z"),
		now: at("2026-01-10T00:00:00.000Z"),
	});

	assert.equal(result.action, "start");
	assert.equal(result.eventType, "boost_start");
	assert.equal(result.data.isBoosting, true);
	assert.equal(result.data.streak, 0);
	assert.equal(result.data.totalBoosts, 1);
	assert.equal(result.data.streakKey, "2026-01-01T00:00:00.000Z");
	assert.equal(
		result.data.observedSince.toISOString(),
		"2026-01-10T00:00:00.000Z",
	);
	assert.equal(result.data.lastEventType, "boost_start");
});

test("transition event keys are unique per member", () => {
	const premiumSince = at("2026-01-01T00:00:00.000Z");
	const now = at("2026-01-01T00:00:00.000Z");
	const first = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state: null,
		premiumSince,
		now,
	});
	const second = planTransition({
		guildId: GUILD_ID,
		userId: "333333333333333333",
		state: null,
		premiumSince,
		now,
	});

	assert.notEqual(first.eventKey, second.eventKey);
	assert.match(first.eventKey, new RegExp(USER_ID));
});

test("tenure is capped at observedSince to avoid retroactive milestones", () => {
	const state = startState({
		isBoosting: true,
		currentPeriodStart: at("2026-01-01T00:00:00.000Z"),
		observedSince: at("2026-01-10T00:00:00.000Z"),
		streakKey: "2026-01-01T00:00:00.000Z",
		totalBoosts: 1,
	});
	const result = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state,
		premiumSince: at("2026-01-01T00:00:00.000Z"),
		now: at("2026-01-11T00:00:00.000Z"),
	});

	assert.equal(result.action, "none");
	assert.equal(result.data.streak, 1);
	assert.equal(tenureDays(state, at("2026-01-11T00:00:00.000Z")), 1);
});

test("unchanged active boost only updates reconciliation time", () => {
	const result = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state: startState({
			isBoosting: true,
			currentPeriodStart: at("2026-01-01T00:00:00.000Z"),
			lastPremiumSince: at("2026-01-01T00:00:00.000Z"),
			streakKey: "2026-01-01T00:00:00.000Z",
			totalBoosts: 1,
		}),
		premiumSince: at("2026-01-01T00:00:00.000Z"),
		now: at("2026-01-03T12:00:00.000Z"),
	});

	assert.equal(result.action, "none");
	assert.equal(result.data.isBoosting, true);
	assert.equal(result.data.streak, 2);
	assert.equal(result.data.totalBoosts, 1);
});

test("stop preserves verified tenure and starts grace", () => {
	const result = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state: startState({
			isBoosting: true,
			currentPeriodStart: at("2026-01-01T00:00:00.000Z"),
			lastPremiumSince: at("2026-01-01T00:00:00.000Z"),
			streakKey: "2026-01-01T00:00:00.000Z",
			totalBoosts: 1,
			longestStreak: 4,
		}),
		premiumSince: null,
		now: at("2026-01-12T00:00:00.000Z"),
		graceDays: 1,
	});

	assert.equal(result.action, "stop");
	assert.equal(result.data.isBoosting, false);
	assert.equal(result.data.streak, 11);
	assert.equal(result.data.longestStreak, 11);
	assert.equal(
		result.data.carriedTenureSeconds,
		11 * 24 * 60 * 60,
	);
	assert.equal(
		result.data.graceUntil.toISOString(),
		"2026-01-13T00:00:00.000Z",
	);
});

test("resume within grace preserves streak and carries tenure", () => {
	const result = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state: startState({
			isBoosting: false,
			currentPeriodStart: at("2026-01-01T00:00:00.000Z"),
			lastPremiumSince: at("2026-01-01T00:00:00.000Z"),
			streakKey: "2026-01-01T00:00:00.000Z",
			totalBoosts: 1,
			streak: 11,
			longestStreak: 11,
			carriedTenureSeconds: 11 * 24 * 60 * 60,
			inactiveSince: at("2026-01-12T00:00:00.000Z"),
			graceUntil: at("2026-01-13T00:00:00.000Z"),
		}),
		premiumSince: at("2026-01-12T12:00:00.000Z"),
		now: at("2026-01-12T13:00:00.000Z"),
		graceDays: 1,
	});

	assert.equal(result.action, "resume");
	assert.equal(result.data.streak, 11);
	assert.equal(result.data.totalBoosts, 2);
	assert.equal(result.data.streakKey, "2026-01-01T00:00:00.000Z");
	assert.equal(result.data.carriedTenureSeconds, 11 * 24 * 60 * 60);
});

test("resume at the exact grace boundary starts a new streak", () => {
	const result = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state: startState({
			isBoosting: false,
			currentPeriodStart: at("2026-01-01T00:00:00.000Z"),
			streakKey: "2026-01-01T00:00:00.000Z",
			totalBoosts: 1,
			carriedTenureSeconds: 11 * 24 * 60 * 60,
			graceUntil: at("2026-01-13T00:00:00.000Z"),
		}),
		premiumSince: at("2026-01-13T00:00:00.000Z"),
		now: at("2026-01-13T00:00:00.000Z"),
		graceDays: 1,
	});

	assert.equal(result.action, "start");
	assert.equal(result.data.streak, 0);
	assert.equal(result.data.totalBoosts, 2);
	assert.equal(result.data.streakKey, "2026-01-13T00:00:00.000Z");
});

test("expired grace resets the streak but keeps longest tenure", () => {
	const result = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state: startState({
			isBoosting: false,
			currentPeriodStart: at("2026-01-01T00:00:00.000Z"),
			streakKey: "2026-01-01T00:00:00.000Z",
			streak: 12,
			longestStreak: 12,
			carriedTenureSeconds: 12 * 24 * 60 * 60,
			graceUntil: at("2026-01-15T00:00:00.000Z"),
		}),
		premiumSince: null,
		now: at("2026-01-16T00:00:00.000Z"),
		graceDays: 1,
	});

	assert.equal(result.action, "expire");
	assert.equal(result.data.streak, 0);
	assert.equal(
		Object.prototype.hasOwnProperty.call(result.data, "longestStreak"),
		false,
	);
	assert.equal(result.data.streakKey, null);
	assert.equal(result.data.currentPeriodStart, null);
});

test("legacy inactive state without graceUntil is expired", () => {
	const result = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state: startState({
			isBoosting: false,
			currentPeriodStart: at("2026-01-01T00:00:00.000Z"),
			streakKey: "2026-01-01T00:00:00.000Z",
		}),
		premiumSince: null,
		now: at("2026-01-16T00:00:00.000Z"),
	});

	assert.equal(result.action, "expire");
	assert.equal(result.data.isBoosting, false);
});

test("legacy streak without a period start is expired", () => {
	const result = planTransition({
		guildId: GUILD_ID,
		userId: USER_ID,
		state: startState({
			isBoosting: false,
			currentPeriodStart: null,
			streak: 4,
			carriedTenureSeconds: 4 * 86400,
		}),
		premiumSince: null,
		now: at("2026-01-16T00:00:00.000Z"),
	});

	assert.equal(result.action, "expire");
	assert.equal(result.data.streak, 0);
	assert.equal(result.data.carriedTenureSeconds, 0);
});

test("time helpers parse and format expected values", () => {
	assert.equal(parseThresholdDays("2w"), 14);
	assert.equal(parseThresholdDays("1mo"), 30);
	assert.equal(parseThresholdDays("1y"), 365);
	assert.equal(parseThresholdDays("0"), null);
	assert.equal(parseThresholdDays("3660"), null);
	assert.equal(parseGraceDays("24"), 24);
	assert.equal(parseGraceDays("31"), null);
	assert.equal(formatDuration(3660), "1h 1m");
	assert.equal(
		tenureDays(
			startState({
				isBoosting: true,
				currentPeriodStart: at("2026-01-01T00:00:00.000Z"),
			}),
			at("2026-01-11T00:00:00.000Z"),
		),
		10,
	);
});

test("placeholder helpers validate and render known values", () => {
	assert.deepEqual(extractPlaceholders("{user} {user} {nope}"), [
		"user",
		"nope",
	]);
	assert.deepEqual(validatePlaceholders("{user} {nope}"), {
		ok: false,
		unknown: ["nope"],
	});
	assert.equal(
		renderPlaceholders("{user} boosted {server}", {
			user: "<@123>",
			server: "Test",
		}),
		"<@123> boosted Test",
	);
	assert.equal(renderPlaceholders("{nope}", {}), "{nope}");
});

test("buildContext exposes boost state and role mentions", () => {
	const context = buildContext({
		guild: {
			id: GUILD_ID,
			name: "Test Guild",
			premiumSubscriptionCount: 7,
			premiumTier: 2,
		},
		user: {
			id: USER_ID,
			username: "booster",
			globalName: "Booster",
			displayAvatarURL: () => "https://cdn.example/avatar.png",
		},
		state: startState({
			isBoosting: true,
			currentPeriodStart: at("2026-01-01T00:00:00.000Z"),
			totalBoosts: 3,
			longestStreak: 20,
		}),
		role: { id: ROLE_ID, name: "Booster" },
		config: { streakGraceDays: 2 },
		now: at("2026-01-11T00:00:00.000Z"),
	});

	assert.equal(context.user, `<@${USER_ID}>`);
	assert.equal(context.userId, USER_ID);
	assert.equal(context.username, "booster");
	assert.equal(context.displayName, "Booster");
	assert.equal(context.server, "Test Guild");
	assert.equal(context.boostCount, "7");
	assert.equal(context.boostTier, "2");
	assert.equal(context.tenureDays, "10");
	assert.equal(context.longestTenure, "20 days");
	assert.equal(context.totalBoosts, "3");
	assert.equal(context.role, `<@&${ROLE_ID}>`);
	assert.equal(context.roleName, "Booster");
	assert.equal(context.graceDays, "2");
});

test("renderer produces a Components V2 payload", () => {
	const template = {
		eventType: "start",
		title: "Thanks {username}",
		body: "{userMention} boosted {server}",
		footer: "Tenure {tenure}",
		color: "#f47fff",
		mentionMode: "user",
		showSeparator: true,
	};
	const payload = renderBoostMessage(template, {
		username: "booster",
		userMention: `<@${USER_ID}>`,
		userId: USER_ID,
		server: "Test Guild",
		tenure: "3 days",
		rewardLines: ["Role granted"],
	});

	assert.equal(payload.flags, 1 << 15);
	assert.equal(payload.allowedMentions.parse.length, 0);
	assert.deepEqual(payload.allowedMentions.users, [USER_ID]);
	assert.equal(payload.components.length, 1);
	const json = payload.components[0].toJSON();
	assert.equal(json.type, 17);
	assert.ok(json.components.length >= 2);
});

test("renderer truncates oversized reward lists", () => {
	const rewardLines = Array.from(
		{ length: 100 },
		() => "**Role granted:** <@&123456789012345678>",
	);
	const payload = renderBoostMessage(
		{
			eventType: "start",
			title: "Thanks",
			body: "You boosted",
			footer: "Tenure 1 day",
		},
		{ rewardLines },
	);
	const json = payload.components[0].toJSON();
	const text = json.components
		.filter((component) => component.type === 10)
		.map((component) => component.content);
	assert.ok(
		text.some((content) => content.includes("more") || content.includes("...")),
	);
	assert.ok(text.join("").length <= 3600);
});

test("renderer never mentions users for role removal templates", () => {
	const payload = renderBoostMessage(
		{
			eventType: "role_remove",
			title: "Role removed",
			body: "{userMention} lost a role",
			mentionMode: "none",
		},
		{ userMention: `<@${USER_ID}>`, userId: USER_ID },
	);
	assert.deepEqual(payload.allowedMentions.users, []);
});

test("preview and URL helpers reject unsafe values", () => {
	assert.equal(safeUrl("javascript:alert(1)"), null);
	assert.equal(safeUrl("https://example.com/a.png"), "https://example.com/a.png");
	assert.equal(parseColor("#f47fff", 0), 0xf47fff);
	assert.equal(parseColor("not-a-color", 123), 123);

	const preview = renderTemplatePreview(
		{ eventType: "start", title: "{server}", body: "hi" },
		{ server: "Test Guild" },
	);
	assert.equal(preview.title, "Test Guild");
	assert.equal(preview.enabled, true);
	assert.equal(preview.showSeparator, true);
});

test("config and rule validation reject unsafe values", () => {
	assert.deepEqual(validateConfigPatch({ streakGraceDays: 2 }), {
		streakGraceDays: 2,
	});
	assert.throws(
		() => validateConfigPatch({ streakGraceDays: 31 }),
		/whole number/,
	);
	assert.throws(() => validateConfigPatch({ nope: true }), /Unknown/);
	assert.deepEqual(validateTemplatePatch({ mentionMode: "none" }), {
		mentionMode: "none",
	});
	assert.throws(
		() => validateTemplatePatch({ mentionMode: "everyone" }),
		/mentionMode/,
	);

	const milestone = normalizeRuleData({
		type: "MILESTONE",
		roleId: ROLE_ID,
		thresholdDays: 30,
	});
	assert.equal(milestone.type, "MILESTONE");
	assert.equal(milestone.thresholdDays, 30);
	assert.equal(milestone.retentionPolicy, "keep");
	assert.throws(
		() =>
			normalizeRuleData({
				type: "MILESTONE",
				roleId: ROLE_ID,
				thresholdDays: 0,
			}),
		/Milestone thresholds/,
	);
	assert.throws(
		() => normalizeRuleData({ type: "ACTIVE" }),
		/roleId is required/,
	);
	assert.throws(
		() =>
			normalizeRuleData(
				{ roleId: "333333333333333333" },
				{
					type: "ACTIVE",
					roleId: ROLE_ID,
					thresholdDays: 0,
					stackPolicy: "stack",
					retentionPolicy: "remove",
				},
			),
		/cannot be changed/,
	);
});


test("resetMemberStreak clears the streak for a tracked member", async () => {
	const { resetMemberStreak } = require("../lib/boost/service");
	let update = null;
	const client = {
		db: {
			prisma: {
				memberBoostStreak: {
					findUnique: async ({ where }) =>
						where.guildId_userId.userId === USER_ID ? { id: "s1" } : null,
					update: async (args) => {
						update = args;
						return args.data;
					},
				},
			},
		},
	};
	const guild = {
		id: GUILD_ID,
		members: { cache: new Map(), fetch: async (id) => ({ id, premiumSince: null }) },
	};
	const result = await resetMemberStreak({ client, guild, userId: USER_ID });
	assert.equal(result.ok, true);
	assert.equal(result.redetected, false);
	assert.equal(update.data.streak, 0);
	assert.equal(update.data.longestStreak, 0);
	assert.equal(update.data.lastEventType, "manual_reset");
	const missing = await resetMemberStreak({ client, guild, userId: "222222222222222222" });
	assert.equal(missing.ok, false);
});
