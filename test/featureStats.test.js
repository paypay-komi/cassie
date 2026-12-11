const test = require("node:test");
const assert = require("node:assert/strict");
const {
	isGameCommand,
	featureForCommand,
	summarizeFeatures,
} = require("../lib/featureStats");

test("featureStats detects game commands", () => {
	assert.equal(isGameCommand("games.trivia"), true);
	assert.equal(isGameCommand("blackjack"), true);
	assert.equal(isGameCommand("say"), false);
});

test("featureStats ignores utility commands and maps features", () => {
	assert.equal(featureForCommand("say"), null);
	assert.equal(featureForCommand("reload.all"), null);
	assert.equal(featureForCommand("chat"), "AI Chat");
	assert.equal(featureForCommand("games.trivia"), "Games");
	assert.equal(featureForCommand("idea.create"), "Idea Wall");
	assert.equal(featureForCommand("afk.set"), "AFK");
});

test("featureStats summarizes and sorts features", () => {
	const rows = [
		{ commandName: "chat", count: 10 },
		{ commandName: "games.trivia", count: 7 },
		{ commandName: "say", count: 1000 },
	];
	const summary = summarizeFeatures(rows);
	assert.deepEqual(summary[0], { name: "AI Chat", count: 10 });
	assert.deepEqual(summary[1], { name: "Games", count: 7 });
	assert.equal(summary.find((entry) => entry.name === "say"), undefined);
});
