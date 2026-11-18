const test = require("node:test");
const assert = require("node:assert/strict");
const ideaBoard = require("../lib/ideas/ideaBoard");
const ideaNotifications = require("../lib/ideas/ideaNotifications");

test("idea board active statuses hide pending ideas from non-owners", () => {
	assert.deepEqual(ideaBoard.statusesForView("active", false), [
		"approved",
		"working",
	]);
	assert.deepEqual(ideaBoard.statusesForView("active", true), [
		"pending",
		"approved",
		"working",
	]);
});

test("completed view only shows completed ideas", () => {
	assert.deepEqual(ideaBoard.statusesForView("completed", false), [
		"completed",
	]);
	assert.deepEqual(ideaBoard.statusesForView("completed", true), [
		"completed",
	]);
});

test("idea actions map to the expected statuses", () => {
	assert.equal(ideaBoard.statusFromAction("approve"), "approved");
	assert.equal(ideaBoard.statusFromAction("working"), "working");
	assert.equal(ideaBoard.statusFromAction("reject"), "rejected");
	assert.equal(ideaBoard.statusFromAction("complete"), "completed");
	assert.equal(ideaBoard.statusFromAction("delete"), null);
});

test("status updates record the matching moderation timestamps", () => {
	const at = new Date("2026-11-17T12:00:00.000Z");
	assert.deepEqual(ideaBoard.statusUpdate("approved", "owner", at), {
		status: "approved",
		approvedBy: "owner",
		approvedAt: at,
	});
	assert.deepEqual(ideaBoard.statusUpdate("rejected", "owner", at), {
		status: "rejected",
		rejectedBy: "owner",
		rejectedAt: at,
	});
	assert.deepEqual(ideaBoard.statusUpdate("completed", "owner", at), {
		status: "completed",
		completedAt: at,
	});
});

test("idea author lines only appear after opting in", () => {
	assert.equal(
		ideaBoard.authorLine({ showAuthor: true, authorName: "Peyton" }),
		"Suggested by Peyton",
	);
	assert.equal(
		ideaBoard.authorLine({ showAuthor: false, authorName: "Peyton" }),
		"",
	);
	assert.equal(ideaBoard.authorLine({ showAuthor: true }), "");
	assert.equal(
		ideaBoard.sanitizeAuthorName("  Peyton   Smith  "),
		"Peyton Smith",
	);
});

test("idea DMs explain every status and include the opt-out hint", () => {
	const expected = {
		approved: "approved",
		working: "worked on",
		rejected: "rejected",
		completed: "Already Added",
		deleted: "deleted",
	};

	for (const [status, needle] of Object.entries(expected)) {
		const message = ideaNotifications.buildIdeaNotification(status, {
			content: "Add  a\n crumb   hunt",
		});
		assert.match(message, new RegExp(needle, "i"));
		assert.match(message, /Add a crumb hunt/);
		assert.match(message, /c\.optout ideas/);
	}

	assert.equal(
		ideaNotifications.buildIdeaNotification("unknown", {
			content: "nope",
		}),
		null,
	);
});

test("idea DM previews collapse whitespace and truncate long content", () => {
	const message = ideaNotifications.buildIdeaNotification("working", {
		content: `${"a".repeat(200)}   b`,
	});
	const preview = message.split("\n").find((line) => line.startsWith("> "));
	assert.equal(preview.length, 182);
	assert.ok(preview.endsWith("..."));
	assert.doesNotMatch(preview, /\s{2,}/);
});
