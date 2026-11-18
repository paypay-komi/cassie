// AI-assisted: regression coverage for shared automod action, deletion,
// strike, keyword/link/caps/mention, and spam-tracker helpers.
const test = require("node:test");
const assert = require("node:assert/strict");
const automod = require("../lib/automod");

test("normalizeActions stacks warn and removes conflicting member actions", () => {
	assert.deepEqual(automod.normalizeActions(["warn", "timeout"]), [
		"warn",
		"timeout",
	]);
	assert.deepEqual(automod.normalizeActions(["timeout", "ban"]), ["ban"]);
	assert.deepEqual(automod.normalizeActions(["kick", "timeout", "warn"]), [
		"warn",
		"kick",
	]);
	assert.deepEqual(automod.normalizeActions(["delete", "bogus"]), []);
});

test("validateActions rejects duplicates and conflicting actions", () => {
	assert.equal(automod.validateActions(["warn", "timeout"]), null);
	assert.match(automod.validateActions(["warn", "warn"]), /Duplicate/);
	assert.match(
		automod.validateActions(["ban", "timeout"]),
		/Ban cannot be combined/,
	);
	assert.match(
		automod.validateActions(["kick", "timeout"]),
		/Kick cannot be combined/,
	);
	assert.match(automod.validateActions(["strip"]), /Unknown punishment/);
});

test("effective actions use filter overrides without resurrecting legacy values", () => {
	const cfg = {
		punishments: ["warn", "timeout"],
		punishment: "warn",
	};
	assert.deepEqual(automod.getEffectiveActions(cfg, null), [
		"warn",
		"timeout",
	]);
	assert.deepEqual(
		automod.getEffectiveActions(cfg, {
			punishmentsOverride: true,
			punishments: ["ban"],
			punishment: "timeout",
		}),
		["ban"],
	);
	assert.deepEqual(
		automod.getEffectiveActions(cfg, {
			punishmentsOverride: true,
			punishments: [],
			punishment: "timeout",
		}),
		[],
	);
	assert.deepEqual(
		automod.getEffectiveActions(cfg, {
			punishmentsOverride: false,
			punishments: ["kick"],
			punishment: "kick",
		}),
		["warn", "timeout"],
	);
});

test("effective deletion supports server default and per-filter overrides", () => {
	assert.equal(automod.getEffectiveDeleteMessage({ deleteMessage: true }), true);
	assert.equal(
		automod.getEffectiveDeleteMessage(
			{ deleteMessage: true },
			{ deleteMessage: false },
		),
		false,
	);
	assert.equal(
		automod.getEffectiveDeleteMessage(
			{ deleteMessage: false },
			{ deleteMessage: true },
		),
		true,
	);
	assert.equal(
		automod.getEffectiveDeleteMessage(
			{ deleteMessage: false },
			{ deleteMessage: null },
		),
		false,
	);
	assert.equal(
		automod.getEffectiveDeleteMessage(null, { punishment: "delete" }),
		true,
	);
});

test("effective timeout duration only uses an override when enabled", () => {
	const cfg = { punishmentDuration: 60 };
	assert.equal(automod.getEffectiveDuration(cfg, null), 60);
	assert.equal(
		automod.getEffectiveDuration(cfg, {
			punishmentsOverride: true,
			punishmentDuration: 0,
		}),
		0,
	);
	assert.equal(
		automod.getEffectiveDuration(cfg, {
			punishmentsOverride: false,
			punishmentDuration: 120,
		}),
		60,
	);
});

test("strike computation applies threshold actions and max-strike fallback", () => {
	const cfg = {
		maxStrikes: 5,
		strikeConfig: [{ strikes: 2, action: "timeout", duration: 60 }],
	};
	assert.deepEqual(automod.computeStrike(cfg, 0), {
		strikes: 1,
		escalation: null,
	});
	assert.deepEqual(automod.computeStrike(cfg, 1), {
		strikes: 2,
		escalation: { strikes: 2, action: "timeout", duration: 60 },
	});
	assert.deepEqual(automod.computeStrike(cfg, 4), {
		strikes: 5,
		escalation: { action: "ban", duration: null, strikes: 5, automatic: true },
	});
	const explicit = {
		maxStrikes: 5,
		strikeConfig: [{ strikes: 5, action: "kick" }],
	};
	assert.equal(automod.computeStrike(explicit, 4).escalation.action, "kick");
});

test("strike decay only resets after the configured quiet period", () => {
	const cfg = { strikeDecayHours: 24 };
	const last = new Date(0);
	assert.equal(automod.shouldResetStrikes(cfg, last, 23 * 3600_000), false);
	assert.equal(automod.shouldResetStrikes(cfg, last, 24 * 3600_000), true);
	assert.equal(automod.shouldResetStrikes({ strikeDecayHours: 0 }, last, 999), false);
	assert.equal(automod.shouldResetStrikes(cfg, null, 999), false);
});

test("caps, links, invites, and keyword filters behave predictably", () => {
	assert.equal(automod.testCaps("THIS IS TOO LOUD", { threshold: 10 }), true);
	assert.equal(automod.testCaps("LOL", { threshold: 10 }), false);
	assert.equal(automod.testCaps("This is fine", { threshold: 10 }), false);
	assert.equal(
		automod.testCaps("look at https://EXAMPLE.COM", { threshold: 10 }),
		false,
	);

	assert.equal(automod.testLinks("see https://example.com", {}), true);
	assert.equal(
		automod.testLinks("see https://example.com", {
			whitelisted: ["example.com"],
		}),
		false,
	);
	assert.equal(
		automod.testLinks("see https://bad.example", {
			whitelisted: ["example.com"],
		}),
		true,
	);
	assert.equal(
		automod.testLinks("see https://notexample.com", {
			whitelisted: ["example.com"],
		}),
		true,
	);
	assert.equal(
		automod.testLinks("see https://sub.example.com", {
			whitelisted: ["example.com"],
		}),
		false,
	);
	assert.equal(
		automod.testLinks("see www.example.com", {
			whitelisted: ["example.com"],
		}),
		false,
	);
	assert.equal(
		automod.testLinks("see https://example.com.", {
			whitelisted: ["example.com"],
		}),
		false,
	);
	assert.equal(
		automod.testLinks("see https://example.com,", {
			whitelisted: ["example.com"],
		}),
		false,
	);

	assert.equal(automod.testInvites("join discord.gg/example"), true);
	assert.equal(automod.testInvites("discord.com/invite/example"), true);
	assert.equal(automod.testInvites("discord.com/channels/1/2"), false);
	assert.equal(automod.testInvites("notdiscord.gg/example"), false);

	assert.equal(
		automod.testKeyword("that is an ass", {
			blacklisted: ["ass"],
			whitelisted: ["class"],
		}),
		true,
	);
	assert.equal(
		automod.testKeyword("this class is fine", {
			blacklisted: ["ass"],
			whitelisted: ["class"],
		}),
		false,
	);
});

test("mass mention catches threshold mentions and @everyone", () => {
	assert.equal(
		automod.testMassMention("<@1> <@2> <@3> <@4>", { threshold: 5 }),
		false,
	);
	assert.equal(
		automod.testMassMention("<@1> <@2> <@3> <@4> <@5>", { threshold: 5 }),
		true,
	);
	assert.equal(automod.testMassMention("@everyone hello", { threshold: 5 }), true);
	assert.equal(automod.testMassMention("@here hello", { threshold: 5 }), true);
	assert.equal(
		automod.testMassMention("mail me at foo@here.com", { threshold: 5 }),
		false,
	);
});

test("role mention restrictions respect protected roles and allowlists", () => {
	const filter = {
		protectedRoleIds: ["100000000000000001", "100000000000000002"],
		allowedRoleIds: ["100000000000000003"],
		allowedUserIds: ["200000000000000001"],
	};

	assert.equal(
		automod.testRoleMention(
			"<@&100000000000000001> hello",
			filter,
			"200000000000000002",
			["100000000000000004"],
		),
		true,
	);
	assert.equal(
		automod.testRoleMention(
			"<@&100000000000000009> hello",
			filter,
			"200000000000000002",
			["100000000000000004"],
		),
		false,
	);
	assert.equal(
		automod.testRoleMention(
			"<@&100000000000000001> hello",
			filter,
			"200000000000000001",
			[],
		),
		false,
	);
	assert.equal(
		automod.testRoleMention(
			"<@&100000000000000001> hello",
			filter,
			"200000000000000002",
			["100000000000000003"],
		),
		false,
	);
	assert.equal(
		automod.testRoleMention(
			"<@200000000000000001> hello",
			filter,
			"200000000000000002",
			[],
		),
		false,
	);
	assert.equal(
		automod.testRoleMention(
			"",
			filter,
			"200000000000000002",
			[],
			["100000000000000002"],
		),
		true,
	);
	assert.equal(
		automod.testRoleMention(
			"<@&100000000000000001> hello",
			{},
			"200000000000000002",
			[],
		),
		false,
	);
});

test("spam tracker counts messages inside the window and exposes tracked ids", () => {
	let result = automod.checkSpamTracker(
		undefined,
		{ threshold: 3, window: 5 },
		"m1",
		1000,
	);
	assert.equal(result.triggered, false);
	assert.equal(result.entry.count, 1);
	result = automod.checkSpamTracker(
		result.entry,
		{ threshold: 3, window: 5 },
		"m2",
		2000,
	);
	assert.equal(result.triggered, false);
	result = automod.checkSpamTracker(
		result.entry,
		{ threshold: 3, window: 5 },
		"m3",
		3000,
	);
	assert.equal(result.triggered, true);
	assert.deepEqual(result.entry.ids, ["m1", "m2", "m3"]);

	const reset = automod.checkSpamTracker(
		result.entry,
		{ threshold: 3, window: 5 },
		"m4",
		10_000,
	);
	assert.equal(reset.triggered, false);
	assert.equal(reset.entry.count, 1);
	assert.deepEqual(reset.entry.ids, ["m4"]);
});
