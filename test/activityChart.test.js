const test = require("node:test");
const assert = require("node:assert/strict");
const { buildLineChartSvg } = require("../lib/activityChart");

const POINTS = [
	{ label: "00:00", messages: 0, voiceSeconds: 0 },
	{ label: "01:00", messages: 10, voiceSeconds: 600 },
	{ label: "02:00", messages: 5, voiceSeconds: 300 },
];
const SERIES = [
	{ key: "messages", label: "Messages", color: "#5865F2" },
	{ key: "voiceSeconds", label: "Voice time", color: "#57F287" },
];

test("buildLineChartSvg renders a line for each series", () => {
	const svg = buildLineChartSvg(POINTS, SERIES, { title: "Activity" });
	assert.match(svg, /<svg /);
	assert.match(svg, /Activity/);
	assert.match(svg, /#5865F2/);
	assert.match(svg, /#57F287/);
	assert.equal((svg.match(/<path /g) || []).length, 2);
});

test("buildLineChartSvg escapes titles and labels", () => {
	const svg = buildLineChartSvg(
		[{ label: "<b>", messages: 1, voiceSeconds: 0 }],
		[SERIES[0]],
		{ title: "<script>" },
	);
	assert.match(svg, /&lt;script&gt;/);
	assert.match(svg, /&lt;b&gt;/);
	assert.doesNotMatch(svg, /<script>/);
});
