// AI-assisted: regression coverage for the shared timeout duration parser.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseDuration, formatDurationShort } = require("../lib/duration");
const moderation = require("../lib/moderation");

test("parseDuration accepts seconds, units, and compound durations", () => {
	assert.equal(parseDuration(90), 90);
	assert.equal(parseDuration("90"), 90);
	assert.equal(parseDuration("90s"), 90);
	assert.equal(parseDuration("30m"), 1800);
	assert.equal(parseDuration("2h"), 7200);
	assert.equal(parseDuration("1d"), 86400);
	assert.equal(parseDuration("1w"), 604800);
	assert.equal(parseDuration("1mo"), 2592000);
	assert.equal(parseDuration("1y"), 31536000);
	assert.equal(parseDuration("1h30m"), 5400);
	assert.equal(parseDuration("1h 30m"), 5400);
	assert.equal(parseDuration("2 hours 15 minutes"), 8100);
	assert.equal(parseDuration("1.5h"), 5400);
	assert.equal(parseDuration("1 week"), 604800);
});

test("parseDuration rejects invalid or partial input", () => {
	assert.equal(parseDuration(""), null);
	assert.equal(parseDuration("abc"), null);
	assert.equal(parseDuration("10x"), null);
	assert.equal(parseDuration("1h nonsense"), null);
	assert.equal(parseDuration("-5m"), null);
	assert.equal(parseDuration(null), null);
	assert.equal(parseDuration(undefined), null);
	assert.equal(parseDuration(-10), null);
});

test("formatDurationShort prints compact units", () => {
	assert.equal(formatDurationShort(0), "");
	assert.equal(formatDurationShort(45), "45s");
	assert.equal(formatDurationShort(5400), "1h 30m");
	assert.equal(formatDurationShort(90061), "1d 1h 1m 1s");
});

test("moderation duration parser shares the units", () => {
	assert.equal(moderation.parseDuration("1h30m"), 5400);
	assert.equal(moderation.parseDuration("2 days"), 172800);
});
