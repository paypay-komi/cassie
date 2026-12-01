const test = require("node:test");
const assert = require("node:assert/strict");
const { parseReminderSchedule } = require("../lib/parseReminderSchedule");

const NOW = new Date("2026-11-08T12:00:00Z");
const UTC = { timeZoneString: "UTC", minsOffset: 0 };

test("parses a date-first reminder with the default time", () => {
	const schedule = parseReminderSchedule(
		["october", "1st", "cosplay", "rye", "pumpkin", "gif"],
		{ now: NOW, timezone: UTC },
	);

	assert.equal(schedule.ok, true);
	assert.equal(schedule.content, "cosplay rye pumpkin gif");
	assert.equal(schedule.remindAt.toISOString(), "2027-10-01T09:00:00.000Z");
	assert.equal(schedule.usedDefaultTime, true);
	assert.equal(schedule.zoneLabel, "UTC");
});

test("parses an explicit 12-hour time after the date", () => {
	const schedule = parseReminderSchedule(
		["October", "1st", "at", "3:30", "pm", "cosplay"],
		{ now: NOW, timezone: UTC },
	);

	assert.equal(schedule.ok, true);
	assert.equal(schedule.content, "cosplay");
	assert.equal(schedule.remindAt.toISOString(), "2027-10-01T15:30:00.000Z");
	assert.equal(schedule.usedDefaultTime, false);
});

test("parses day-first dates with an explicit year", () => {
	const schedule = parseReminderSchedule(
		["1st", "October", "2027", "15:30", "cosplay"],
		{ now: NOW, timezone: UTC },
	);

	assert.equal(schedule.ok, true);
	assert.equal(schedule.content, "cosplay");
	assert.equal(schedule.remindAt.toISOString(), "2027-10-01T15:30:00.000Z");
});

test("parses ISO dates", () => {
	const schedule = parseReminderSchedule(
		["2027-10-01T15:30", "cosplay"],
		{ now: NOW, timezone: UTC },
	);

	assert.equal(schedule.ok, true);
	assert.equal(schedule.content, "cosplay");
	assert.equal(schedule.remindAt.toISOString(), "2027-10-01T15:30:00.000Z");
});

test("keeps the existing trailing relative-duration syntax", () => {
	const schedule = parseReminderSchedule(["Buy", "milk", "10h", "30m"], {
		now: NOW,
		timezone: UTC,
	});

	assert.equal(schedule.ok, true);
	assert.equal(schedule.content, "Buy milk");
	assert.equal(schedule.remindAt.toISOString(), "2026-11-08T22:30:00.000Z");
	assert.equal(schedule.usedDefaultTime, false);
});

test("uses the next occurrence when no year is given", () => {
	const schedule = parseReminderSchedule(["october", "1st", "cosplay"], {
		now: new Date("2026-09-30T12:00:00Z"),
		timezone: UTC,
	});

	assert.equal(schedule.ok, true);
	assert.equal(schedule.remindAt.toISOString(), "2026-10-01T09:00:00.000Z");
});

test("accepts an optional on prefix and abbreviated month", () => {
	const schedule = parseReminderSchedule(["on", "oct.", "1", "cosplay"], {
		now: NOW,
		timezone: UTC,
	});

	assert.equal(schedule.ok, true);
	assert.equal(schedule.content, "cosplay");
	assert.equal(schedule.remindAt.toISOString(), "2027-10-01T09:00:00.000Z");
});

test("rejects an explicitly past date", () => {
	const schedule = parseReminderSchedule(["2020-01-01", "old"], {
		now: NOW,
		timezone: UTC,
	});

	assert.equal(schedule.ok, false);
	assert.equal(schedule.code, "past_date");
});

test("rolls February 29 to the next valid leap year", () => {
	const schedule = parseReminderSchedule(["february", "29th", "birthday"], {
		now: NOW,
		timezone: UTC,
	});

	assert.equal(schedule.ok, true);
	assert.equal(schedule.remindAt.toISOString(), "2028-02-29T09:00:00.000Z");
});

test("uses a fixed user offset for date-only reminders", () => {
	const schedule = parseReminderSchedule(["october", "1st", "cosplay"], {
		now: NOW,
		timezone: { timeZoneString: "NONE", minsOffset: -240 },
	});

	assert.equal(schedule.ok, true);
	assert.equal(schedule.remindAt.toISOString(), "2027-10-01T13:00:00.000Z");
	assert.equal(schedule.zoneLabel, "UTC-4");
});

test("rejects invalid calendar dates", () => {
	const schedule = parseReminderSchedule(
		["February", "30", "2027", "birthday"],
		{ now: NOW, timezone: UTC },
	);

	assert.equal(schedule.ok, false);
	assert.equal(schedule.code, "invalid_date");
});

test("requires content after the date", () => {
	const schedule = parseReminderSchedule(["october", "1st"], {
		now: NOW,
		timezone: UTC,
	});

	assert.equal(schedule.ok, false);
	assert.equal(schedule.code, "missing_content");
});

test("parses natural 'in <duration> <content>' phrasing", () => {
	const schedule = parseReminderSchedule(
		["in", "1", "minute", "take", "out", "the", "trash"],
		{ now: NOW, timezone: UTC },
	);

	assert.equal(schedule.ok, true);
	assert.equal(schedule.content, "take out the trash");
	assert.equal(
		schedule.remindAt.toISOString(),
		"2026-11-08T12:01:00.000Z",
	);
});

test("parses natural 'after <duration> <content>' with multiple units", () => {
	const schedule = parseReminderSchedule(
		["after", "1", "hour", "30", "minutes", "stretch"],
		{ now: NOW, timezone: UTC },
	);

	assert.equal(schedule.ok, true);
	assert.equal(schedule.content, "stretch");
	assert.equal(
		schedule.remindAt.toISOString(),
		"2026-11-08T13:30:00.000Z",
	);
});

test("parses word units without the 'in' prefix", () => {
	const schedule = parseReminderSchedule(["call", "mom", "2", "hours"], {
		now: NOW,
		timezone: UTC,
	});

	assert.equal(schedule.ok, true);
	assert.equal(schedule.content, "call mom");
	assert.equal(
		schedule.remindAt.toISOString(),
		"2026-11-08T14:00:00.000Z",
	);
});

test("natural phrasing still reports missing content", () => {
	const schedule = parseReminderSchedule(["in", "10", "minutes"], {
		now: NOW,
		timezone: UTC,
	});

	assert.equal(schedule.ok, false);
	assert.equal(schedule.code, "missing_content");
});
