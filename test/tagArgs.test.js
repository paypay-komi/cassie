const test = require("node:test");
const assert = require("node:assert/strict");
const {
	normalizeTagName,
	splitNameAndContent,
	parseTagName,
} = require("../lib/tagArgs");

test("normalizeTagName trims, collapses whitespace, and lowercases", () => {
	assert.equal(normalizeTagName("  Rules   Of Life  "), "rules of life");
});

test("splitNameAndContent keeps the legacy first-word syntax", () => {
	assert.deepEqual(splitNameAndContent(["rules", "No", "spamming!"]), {
		name: "rules",
		content: "No spamming!",
	});
});

test("splitNameAndContent supports quoted multi-word names", () => {
	assert.deepEqual(
		splitNameAndContent(['"rules', "of", 'life"', "Be", "nice"]),
		{ name: "rules of life", content: "Be nice" },
	);
});

test("splitNameAndContent supports pipe-delimited multi-word names", () => {
	assert.deepEqual(
		splitNameAndContent(["rules", "of", "life", "|", "Be", "nice"]),
		{ name: "rules of life", content: "Be nice" },
	);
});

test("splitNameAndContent handles empty input", () => {
	assert.deepEqual(splitNameAndContent([]), { name: "", content: "" });
	assert.deepEqual(splitNameAndContent(["rules"]), {
		name: "rules",
		content: "",
	});
});

test("parseTagName handles multi-word and quoted names", () => {
	assert.equal(parseTagName(["rules", "of", "life"]), "rules of life");
	assert.equal(parseTagName(['"rules', "of", 'life"']), "rules of life");
	assert.equal(
		parseTagName(["rules", "of", "life", "|", "ignored"]),
		"rules of life",
	);
});

test("tag add subcommand module loads", () => {
	const command = require("../commands/text/tag/add");
	assert.equal(command.name, "add");
	assert.equal(command.parent, "tag");
	assert.equal(typeof command.execute, "function");
});

test("tag parent dispatches to add when the handler routes to the parent", async () => {
	const tag = require("../commands/text/tag");
	let receivedArgs = null;
	const fakeAdd = {
		execute: async (_message, args) => {
			receivedArgs = args;
		},
	};
	const message = {
		client: {
			textCommands: new Map([
				["tag", { subcommands: { add: fakeAdd } }],
			]),
		},
	};

	await tag.execute(message, ["add", "rules", "No", "spamming!"]);

	assert.deepEqual(receivedArgs, ["rules", "No", "spamming!"]);
});
