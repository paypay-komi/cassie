const test = require("node:test");
const assert = require("node:assert/strict");
const crosschannel = require("../lib/crosschannel");
const automation = require("../lib/automation");

test("crosschannel create defaults are disabled and safe", () => {
	const defaults = crosschannel.defaultsForCreate();
	assert.equal(defaults.enabled, false);
	assert.equal(defaults.threshold, 3);
	assert.equal(defaults.window, 4);
	assert.equal(defaults.punishment, "timeout");
	assert.deepEqual(defaults.punishments, ["timeout"]);
	assert.equal(defaults.punishmentsOverride, true);
	assert.equal(defaults.deleteMessage, true);
	assert.equal(defaults.punishmentDuration, 30);
	assert.equal(defaults.logAttachments, true);
});

test("crosschannel create preserves an explicit empty duration", () => {
	const defaults = crosschannel.defaultsForCreate({ punishmentDuration: null });
	assert.equal(defaults.punishmentDuration, null);
});

test("crosschannel settings honor stored filter values", () => {
	const settings = crosschannel.getSettings(
		{
			threshold: 5,
			window: 8,
			punishments: ["ban"],
			punishmentsOverride: true,
			punishment: "ban",
			deleteMessage: false,
			punishmentDuration: 60,
			offenderRoleId: "role",
			logAttachments: false,
		},
		{ punishments: [], deleteMessage: true },
	);
	assert.deepEqual(settings, {
		threshold: 5,
		window: 8,
		punishments: ["ban"],
		punishment: "ban",
		deleteMessage: false,
		punishmentDuration: 60,
		offenderRoleId: "role",
		logAttachments: false,
	});
});

test("crosschannel settings fall back to automod defaults", () => {
	const settings = crosschannel.getSettings(null, {
		punishments: ["kick"],
		punishment: "kick",
		punishmentDuration: 120,
		deleteMessage: false,
	});
	assert.equal(settings.threshold, 3);
	assert.equal(settings.window, 4);
	assert.deepEqual(settings.punishments, ["kick"]);
	assert.equal(settings.punishment, "kick");
	assert.equal(settings.deleteMessage, false);
	assert.equal(settings.punishmentDuration, 120);
});

test("crosschannel reports an unset timeout as the default duration", () => {
	const settings = crosschannel.getSettings(
		{
			punishmentsOverride: true,
			punishments: ["timeout"],
			punishmentDuration: 0,
		},
		{},
	);
	assert.equal(settings.punishmentDuration, 0);
	assert.equal(settings.deleteMessage, false);
});

test("tracker triggers after the configured number of channel hops", () => {
	const settings = { threshold: 3, window: 4 };
	let result = crosschannel.advanceTracker(
		null,
		{ channelId: "a", messageId: "1" },
		settings,
		1000,
	);
	assert.equal(result.triggered, false);
	assert.equal(result.entry.heatlvl, 1);

	result = crosschannel.advanceTracker(
		result.entry,
		{ channelId: "a", messageId: "2" },
		settings,
		2000,
	);
	assert.equal(result.triggered, false);

	result = crosschannel.advanceTracker(
		result.entry,
		{ channelId: "b", messageId: "3" },
		settings,
		3000,
	);
	assert.equal(result.triggered, false);
	assert.equal(result.entry.heatlvl, 2);

	result = crosschannel.advanceTracker(
		result.entry,
		{ channelId: "c", messageId: "4" },
		settings,
		4000,
	);
	assert.equal(result.triggered, false);
	assert.equal(result.entry.heatlvl, 3);

	result = crosschannel.advanceTracker(
		result.entry,
		{ channelId: "d", messageId: "5" },
		settings,
		5000,
	);
	assert.equal(result.triggered, true);
	assert.equal(result.alreadyPunished, false);
	assert.equal(result.entry.punished, true);
	assert.deepEqual(
		result.messages.map((m) => m.messageId),
		["1", "3", "4", "5"],
	);
});

test("tracker resets after the window expires", () => {
	const settings = { threshold: 3, window: 4 };
	const first = crosschannel.advanceTracker(
		null,
		{ channelId: "a", messageId: "1" },
		settings,
		1000,
	);
	const next = crosschannel.advanceTracker(
		first.entry,
		{ channelId: "b", messageId: "2" },
		settings,
		7000,
	);
	assert.equal(next.triggered, false);
	assert.equal(next.entry.heatlvl, 1);
	assert.deepEqual(next.entry.messages, [
		{ channelId: "b", messageId: "2" },
	]);
});

test("pruneTracker removes stale guild-user entries", () => {
	const tracker = new Map([
		["fresh", { lastSeen: 9500 }],
		["stale", { lastSeen: 1000 }],
	]);
	assert.equal(crosschannel.pruneTracker(tracker, 10_000, 5_000), 1);
	assert.equal(tracker.has("fresh"), true);
	assert.equal(tracker.has("stale"), false);
});

test("automod exemptions support user, channel, and role targets", () => {
	const cfg = {
		exemptions: [
			{ targetType: "user", targetId: "u1" },
			{ targetType: "channel", targetId: "c1" },
			{ targetType: "role", targetId: "r1" },
		],
	};
	assert.equal(automation.isAutomodExempt(cfg, "u1", "c2", []), true);
	assert.equal(automation.isAutomodExempt(cfg, "u2", "c1", []), true);
	assert.equal(automation.isAutomodExempt(cfg, "u2", "c2", ["r1"]), true);
	assert.equal(automation.isAutomodExempt(cfg, "u2", "c2", ["r2"]), false);
});

test("automod timeout falls back to one hour when no duration is set", async () => {
	let timeoutMs = null;
	const member = {
		id: "u1",
		timeout: async (ms) => {
			timeoutMs = ms;
		},
	};
	const action = await automation.applyAutomodPunishment(
		{ user: { id: "bot" }, db: { prisma: {} } },
		{ id: "g1" },
		member,
		{
			punishment: "timeout",
			filters: [
				{
					type: "crosschannel",
					punishment: "timeout",
					punishmentDuration: null,
				},
			],
		},
		"crosschannel",
	);
	assert.equal(action, "timeout");
	assert.equal(timeoutMs, 3_600_000);
});

test("crosschannel command module loads", () => {
	const command = require("../commands/text/automod/crosschannel");
	assert.equal(command.name, "crosschannel");
	assert.equal(command.parent, "automod");
	assert.equal(typeof command.execute, "function");
});
