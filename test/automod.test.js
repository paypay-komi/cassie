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

test("account age filter compares account creation to the day threshold", () => {
	const now = Date.UTC(2026, 0, 10);
	const daysAgo = (days) => new Date(now - days * 24 * 60 * 60 * 1000);
	assert.equal(
		automod.testAccountAge({ createdAt: daysAgo(2) }, { threshold: 7 }, now),
		true,
	);
	assert.equal(
		automod.testAccountAge({ createdAt: daysAgo(6) }, { threshold: 7 }, now),
		true,
	);
	assert.equal(
		automod.testAccountAge({ createdAt: daysAgo(10) }, { threshold: 7 }, now),
		false,
	);
	assert.equal(automod.testAccountAge({ createdAt: daysAgo(2) }, {}, now), true);
	assert.equal(automod.testAccountAge({}, { threshold: 7 }, now), false);
	assert.equal(
		automod.testAccountAge({ createdAt: daysAgo(0) }, { threshold: 0 }, now),
		true,
	);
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
		automod.testLinks("https://tenor.com/view/bunny-hop-gif-12345", {}),
		false,
	);
	assert.equal(
		automod.testLinks("https://media.giphy.com/media/abc/giphy.gif", {}),
		false,
	);
	assert.equal(
		automod.testLinks("https://media.discordapp.net/attachments/1/2/bun.gif?ex=1", {}),
		false,
	);
	assert.equal(
		automod.testLinks("https://cdn.discordapp.com/attachments/1/2/payload.exe", {}),
		true,
	);
	assert.equal(automod.testLinks("https://tenor.com.evil.example/x", {}), true);
	assert.equal(
		automod.testLinks("https://tenor.com/view/a-gif-1 https://example.com", {}),
		true,
	);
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

test("links filter accepts per-role extra allowed domains", () => {
	const filter = { whitelisted: ["example.com"] };
	assert.equal(automod.testLinks("see https://partner.org", filter), true);
	assert.equal(
		automod.testLinks("see https://partner.org", filter, ["partner.org"]),
		false,
	);
	assert.equal(
		automod.testLinks("see https://evil.org", filter, ["partner.org"]),
		true,
	);
});

test("resolveRoleOverride handles exempt, only, and allow rules", () => {
	const overrides = [
		{ filterType: "links", roleId: "1", mode: "exempt" },
		{ filterType: "links", roleId: "2", mode: "allow", values: ["partner.org"] },
		{ filterType: "keyword", roleId: "3", mode: "only" },
		{ filterType: "regex:spam", roleId: "4", mode: "only" },
	];

	const exempt = automod.resolveRoleOverride(overrides, "links", ["1"]);
	assert.equal(exempt.skip, true);
	assert.equal(exempt.exempt, true);

	const allowed = automod.resolveRoleOverride(overrides, "links", ["2"]);
	assert.equal(allowed.skip, false);
	assert.deepEqual(allowed.allowedDomains, ["partner.org"]);

	const notAllowed = automod.resolveRoleOverride(overrides, "links", ["9"]);
	assert.equal(notAllowed.skip, false);
	assert.deepEqual(notAllowed.allowedDomains, []);

	const onlyMatched = automod.resolveRoleOverride(overrides, "keyword", ["3"]);
	assert.equal(onlyMatched.skip, false);
	assert.equal(onlyMatched.only, true);

	const onlyMissed = automod.resolveRoleOverride(overrides, "keyword", ["9"]);
	assert.equal(onlyMissed.skip, true);

	const regexMiss = automod.resolveRoleOverride(
		overrides,
		automod.regexOverrideKey("spam"),
		["9"],
	);
	assert.equal(regexMiss.skip, true);

	const regexHit = automod.resolveRoleOverride(
		overrides,
		automod.regexOverrideKey("spam"),
		["4"],
	);
	assert.equal(regexHit.skip, false);

	const none = automod.resolveRoleOverride(overrides, "caps", ["1"]);
	assert.equal(none.skip, false);
	assert.equal(none.only, false);
});

test("notify message formats placeholders and pings", () => {
	const filter = {
		notifyMessage: "{user}, no {reason} in {channel}",
		notifyPing: "user",
	};
	assert.equal(
		automod.formatNotifyMessage(filter, {
			user: "123",
			channel: "456",
			reason: "links",
		}),
		"<@123>, no links in <#456>",
	);
	assert.equal(automod.formatNotifyMessage({ notifyMessage: "" }), null);

	const user = automod.notifyMentions({ notifyPing: "user" }, "123");
	assert.equal(user.prefix, "<@123>");
	assert.deepEqual(user.allowedMentions.users, ["123"]);

	const role = automod.notifyMentions(
		{ notifyPing: "role", notifyRoleId: "999" },
		"123",
	);
	assert.equal(role.prefix, "<@&999>");
	assert.deepEqual(role.allowedMentions.roles, ["999"]);

	const everyone = automod.notifyMentions({ notifyPing: "everyone" }, "123");
	assert.equal(everyone.prefix, "@everyone");
	assert.deepEqual(everyone.allowedMentions.parse, ["everyone"]);

	const none = automod.notifyMentions({ notifyPing: "nonsense" }, "123");
	assert.equal(none.prefix, "");
	assert.deepEqual(none.allowedMentions, { parse: [], users: [], roles: [] });
});



test("matchesBannedReaction matches unicode, custom name, id and mention forms", () => {
	assert.equal(
		automod.matchesBannedReaction({ name: "🔞", id: null }, ["🔞"]),
		"🔞",
	);
	assert.equal(
		automod.matchesBannedReaction({ name: "poop", id: "123" }, ["poop"]),
		"poop",
	);
	assert.equal(
		automod.matchesBannedReaction({ name: "poop", id: "123" }, ["123"]),
		"123",
	);
	assert.equal(
		automod.matchesBannedReaction({ name: "poop", id: "123" }, ["<:poop:123>"]),
		"<:poop:123>",
	);
	assert.equal(
		automod.matchesBannedReaction({ name: "poop", id: "123" }, [":poop:"]),
		":poop:",
	);
	assert.equal(
		automod.matchesBannedReaction({ name: "❤️", id: null }, ["❤"]),
		"❤",
	);
});

test("matchesBannedReaction ignores empty lists and misses", () => {
	assert.equal(automod.matchesBannedReaction({ name: "🔞" }, []), null);
	assert.equal(automod.matchesBannedReaction({ name: "🔞" }, ["🍆"]), null);
	assert.equal(automod.matchesBannedReaction(null, ["🍆"]), null);
});

test("no-avatar filter matches default avatars and respects the toggle", () => {
	assert.equal(automod.isDefaultAvatar({ avatar: null }), true);
	assert.equal(automod.isDefaultAvatar({ avatar: "abc" }), false);
	assert.equal(automod.isDefaultAvatar({ avatar: null, bot: true }), false);
	assert.equal(automod.testNoAvatar({ avatar: null }, {}), true);
	assert.equal(
		automod.testNoAvatar({ avatar: null }, { matchDefaultAvatar: false }),
		false,
	);
	assert.equal(automod.testNoAvatar({ avatar: "abc" }, {}), false);
	assert.equal(automod.testNoAvatar({ avatar: null, bot: true }, {}), false);
});

test("join grace seconds default to one hour and clamp to 30 days", () => {
	assert.equal(automod.getJoinGraceSeconds({}), 3600);
	assert.equal(automod.getJoinGraceSeconds({ window: 60 }), 60);
	assert.equal(automod.getJoinGraceSeconds({ window: 1 }), 60);
	assert.equal(automod.getJoinGraceSeconds({ window: 99999999 }), 2592000);
});

test("DM text supports placeholders and a default message", () => {
	assert.equal(
		automod.formatDmMessage(
			{ dmMessage: "{guild}: {reason} ({action})" },
			{ guild: "Test", reason: "links", action: "warn" },
		),
		"Test: links (warn)",
	);
	assert.match(
		automod.formatDmMessage({}, { guild: "Test", reason: "links" }),
		/Automod in Test: links/,
	);
	assert.match(automod.formatDmMessage({ dmMessage: "" }), /Action taken/);
});
