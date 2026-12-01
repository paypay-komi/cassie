const test = require("node:test");
const assert = require("node:assert/strict");
const { formatAutoroleList, PAGE_SIZE } = require("../lib/autoroleList");

test("formatAutoroleList shows configured roles and requirements", () => {
	const result = formatAutoroleList(
		[
			{ roleId: "1", expression: "messageCount >= 100" },
			{ roleId: "2", expression: "voiceSeconds >= 7200" },
		],
		{ roleLabel: (id) => `@role-${id}` },
	);

	assert.equal(result.total, 2);
	assert.equal(result.totalPages, 1);
	assert.match(result.text, /\*\*2\*\* configured/);
	assert.match(result.text, /@role-1/);
	assert.match(result.text, /messageCount >= 100/);
	assert.match(result.text, /@role-2/);
});

test("formatAutoroleList paginates and links to the next page", () => {
	const requirements = Array.from({ length: PAGE_SIZE + 2 }, (_, i) => ({
		roleId: String(i + 1),
		expression: `messageCount >= ${i + 1}`,
	}));

	const first = formatAutoroleList(requirements);
	assert.equal(first.page, 1);
	assert.equal(first.totalPages, 2);
	assert.match(first.text, new RegExp(`autorole list 2`));
	assert.doesNotMatch(first.text, /roleId/);

	const second = formatAutoroleList(requirements, { page: 2 });
	assert.equal(second.page, 2);
	assert.match(second.text, /autorole list 1/);
	assert.match(second.text, /messageCount >= 11/);
});

test("formatAutoroleList escapes backticks in expressions", () => {
	const result = formatAutoroleList([
		{ roleId: "1", expression: "messageCount >= `100`" },
	]);
	assert.match(result.text, /messageCount >= \\`100\\`/);
});
