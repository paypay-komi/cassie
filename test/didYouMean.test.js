const test = require("node:test");
const assert = require("node:assert/strict");
const didYouMean = require("../lib/didyoumean");
const { looksLikeMisspelledSubcommand } = require("../lib/didyoumean");

function commandMap() {
	const ping = { name: "ping" };
	const anime = {
		name: "anime",
		subcommands: {},
	};
	anime.subcommands.search = { name: "search", parentRef: anime };
	anime.subcommands.manga = { name: "manga", parentRef: anime };
	const music = {
		name: "music",
		aliases: ["play"],
		subcommands: {},
	};
	music.subcommands.play = { name: "play", parentRef: music };
	music.subcommands.skip = { name: "skip", parentRef: music, aliases: ["next"] };
	return new Map([
		["ping", ping],
		["anime", anime],
		["music", music],
	]);
}

test("didYouMean matches the command word rather than the whole query", () => {
	const commands = commandMap();
	assert.equal(didYouMean("pign", commands), "ping");
	assert.equal(didYouMean("serch", commands), "anime search");
	assert.equal(didYouMean("musci", commands), "music");
	assert.equal(didYouMean("ply", commands), "play");
});

test("looksLikeMisspelledSubcommand catches typos and leaves song titles alone", () => {
	const music = commandMap().get("music");
	assert.equal(looksLikeMisspelledSubcommand("pla", music), true);
	assert.equal(looksLikeMisspelledSubcommand("skipp", music), true);
	assert.equal(looksLikeMisspelledSubcommand("never", music), false);
	assert.equal(looksLikeMisspelledSubcommand("q", music), false);
});
