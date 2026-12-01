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
