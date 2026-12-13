const test = require("node:test");
const assert = require("node:assert/strict");

test("local button handler loads after trivia was removed", async () => {
	const handler = require("../events/localButtons");
	assert.equal(typeof handler.execute, "function");

	let replied = false;
	await handler.execute(
		{},
		{
			isButton: () => true,
			customId: "trivia:round:0",
			user: { id: "1" },
			replied: false,
			deferred: false,
			reply: async () => {
				replied = true;
			},
		},
	);
	assert.equal(replied, false);
});
