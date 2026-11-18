const test = require("node:test");
const assert = require("node:assert/strict");
const {
	formatUtcOffset,
	getUtcOffset,
	normalizeUtcOffset,
	parseTimeOfDay,
} = require("../lib/parseTimeOfDay");

test("parses 12-hour times with and without minutes", () => {
	assert.deepEqual(parseTimeOfDay("9:30 PM"), { hour: 21, minute: 30 });
	assert.deepEqual(parseTimeOfDay("9:30pm"), { hour: 21, minute: 30 });
	assert.deepEqual(parseTimeOfDay("9pm"), { hour: 21, minute: 0 });
	assert.deepEqual(parseTimeOfDay("12:05 AM"), { hour: 0, minute: 5 });
	assert.deepEqual(parseTimeOfDay("12:05 PM"), { hour: 12, minute: 5 });
	assert.deepEqual(parseTimeOfDay("9:30 p.m."), { hour: 21, minute: 30 });
});

test("parses 24-hour times with and without a colon", () => {
	assert.deepEqual(parseTimeOfDay("21:30"), { hour: 21, minute: 30 });
	assert.deepEqual(parseTimeOfDay("2130"), { hour: 21, minute: 30 });
	assert.deepEqual(parseTimeOfDay("00:15"), { hour: 0, minute: 15 });
	assert.deepEqual(parseTimeOfDay("9:30"), { hour: 9, minute: 30 });
});

test("rejects invalid times", () => {
	assert.equal(parseTimeOfDay(""), null);
	assert.equal(parseTimeOfDay("25:00"), null);
	assert.equal(parseTimeOfDay("24:00"), null);
	assert.equal(parseTimeOfDay("9:70"), null);
	assert.equal(parseTimeOfDay("13 PM"), null);
});

test("calculates and normalizes UTC offsets", () => {
	const now = new Date("2026-11-08T12:00:00Z");

	assert.equal(getUtcOffset(9, 30, now), -150);
	assert.equal(getUtcOffset(23, 0, now), 660);
	assert.equal(getUtcOffset(3, 0, now), -540);
	assert.equal(normalizeUtcOffset(780), 780);
	assert.equal(normalizeUtcOffset(840), 840);
	assert.equal(normalizeUtcOffset(-780), 660);
	assert.equal(normalizeUtcOffset(900), -540);
});

test("formats UTC offsets", () => {
	assert.equal(formatUtcOffset(0), "UTC+00:00");
	assert.equal(formatUtcOffset(-300), "UTC-05:00");
	assert.equal(formatUtcOffset(330), "UTC+05:30");
});
