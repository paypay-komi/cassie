const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveNested } = require("../events/textCommandHandeler");

function afkTree() {
	return {
		name: "afk",
		subcommands: {
			set: { name: "set", execute() {} },
			remove: { name: "remove", execute() {} },
		},
		defaultSubcommand: "set",
	};
}

test("default subcommand keeps the full argument list without duplicating", () => {
	const args = ["testiung", "testing", "2123"];
	const { command, path } = resolveNested(afkTree(), args);

	assert.equal(command.name, "set");
	assert.deepEqual(path, ["afk", "set"]);
	assert.deepEqual(args, ["testiung", "testing", "2123"]);
});

test("an explicit subcommand still consumes its name", () => {
	const args = ["remove", "because"];
	const { command } = resolveNested(afkTree(), args);

	assert.equal(command.name, "remove");
	assert.deepEqual(args, ["because"]);
});

test("default subcommand runs with no args when none are given", () => {
	const args = [];
	const { command } = resolveNested(afkTree(), args);

	assert.equal(command.name, "set");
	assert.deepEqual(args, []);
});

test("nested default subcommand does not duplicate the unmatched arg", () => {
	const tree = {
		name: "animal",
		subcommands: {
			cat: {
				name: "cat",
				subcommands: {
					image: { name: "image", execute() {} },
					gif: { name: "gif", execute() {} },
				},
				defaultSubcommand: "image",
			},
		},
	};
	const args = ["cat", "fluffy"];
	const { command, path } = resolveNested(tree, args);

	assert.equal(command.name, "image");
	assert.deepEqual(path, ["animal", "cat", "image"]);
	assert.deepEqual(args, ["fluffy"]);
});

function musicTree() {
	const music = {
		name: "music",
		defaultSubcommand: "play",
		subcommands: {},
	};
	music.subcommands.play = { name: "play", parentRef: music, execute() {} };
	music.subcommands.skip = {
		name: "skip",
		parentRef: music,
		aliases: ["next"],
		execute() {},
	};
	music.subcommands.queue = {
		name: "queue",
		parentRef: music,
		aliases: ["q"],
		execute() {},
	};
	return music;
}

test("a song title still falls through to the default play subcommand", () => {
	const args = ["never", "gonna", "give", "you", "up"];
	const { command, path, unmatched } = resolveNested(musicTree(), args);

	assert.equal(command.name, "play");
	assert.deepEqual(path, ["music", "play"]);
	assert.equal(unmatched, null);
	assert.deepEqual(args, ["never", "gonna", "give", "you", "up"]);
});

test("a misspelled music subcommand does not fall through to play", () => {
	const args = ["pla", "never", "gonna"];
	const { command, path, unmatched } = resolveNested(musicTree(), args);

	assert.equal(command.name, "music");
	assert.deepEqual(path, ["music"]);
	assert.equal(unmatched, "pla");
	assert.deepEqual(args, ["pla", "never", "gonna"]);
});
