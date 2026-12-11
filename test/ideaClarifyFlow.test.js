const test = require("node:test");
const assert = require("node:assert/strict");
const {
	cleanQuestions,
	buildQuestionPayload,
	buildPreviewPayload,
} = require("../lib/ideas/ideaClarifyFlow");

test("cleanQuestions caps questions and options and drops empty entries", () => {
	const questions = cleanQuestions([
		{ question: "  What does it do?  ", options: ["A", "B", "C", "D", "E"] },
		{ question: "" },
		{ question: "Who is it for?", options: ["Users", ""] },
		{ question: "How does it work?" },
		{ question: "Should be dropped" },
	]);

	assert.equal(questions.length, 3);
	assert.equal(questions[0].question, "What does it do?");
	assert.deepEqual(questions[0].options, ["A", "B", "C", "D"]);
	assert.deepEqual(questions[1].options, ["Users"]);
	assert.deepEqual(questions[2].options, []);
});

test("buildQuestionPayload adds option buttons plus skip", () => {
	const payload = buildQuestionPayload(
		{ question: "Pick one", options: ["A", "B"] },
		0,
		2,
		["A", "B"],
	);
	const buttons = payload.components[0].components.map(
		(button) => button.data.custom_id,
	);

	assert.deepEqual(buttons, ["idea_q_0", "idea_q_1", "idea_q_skip"]);
	assert.match(payload.content, /Question 1\/2/);
});

test("buildPreviewPayload offers improved and original when changed", () => {
	const payload = buildPreviewPayload("Improved idea", "Original idea");
	const buttons = payload.components[0].components.map(
		(button) => button.data.custom_id,
	);

	assert.deepEqual(buttons, [
		"idea_preview_improved",
		"idea_preview_original",
		"idea_preview_edit",
		"idea_preview_cancel",
	]);
	assert.match(payload.content, /Improved idea/);
});

test("buildPreviewPayload offers one submit button when unchanged", () => {
	const payload = buildPreviewPayload("Same idea", "Same idea");
	const buttons = payload.components[0].components.map(
		(button) => button.data.custom_id,
	);

	assert.deepEqual(buttons, [
		"idea_preview_improved",
		"idea_preview_edit",
		"idea_preview_cancel",
	]);
});
