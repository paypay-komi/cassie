// c.say control buttons.
const test = require("node:test");
const assert = require("node:assert/strict");

const { sayControlsRow } = require("../lib/sayControls");

test("say controls encode the invoker id", () => {
	const row = sayControlsRow("123456789012345678");
	const [edit, remove] = row.components;
	assert.equal(edit.data.custom_id, "say:edit:123456789012345678");
	assert.equal(edit.data.label, "Edit");
	assert.equal(remove.data.custom_id, "say:delete:123456789012345678");
	assert.equal(remove.data.label, "Delete");
});
