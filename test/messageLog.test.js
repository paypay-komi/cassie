// Regression coverage for the deleted-message logging filter/scope logic.
const test = require("node:test");
const assert = require("node:assert/strict");
const ml = require("../lib/messageLog");

const shape = (overrides = {}) =>
	ml.messageShape({
		content: "",
		attachments: [],
		embeds: [],
		stickers: [],
		channelId: "chan-1",
		categoryId: "cat-1",
		authorId: "user-1",
		...overrides,
	});

test("normalizeFilters applies defaults and drops junk", () => {
	const f = ml.normalizeFilters({
		text: "bogus",
		media: ["image", "image", "nope", "video"],
		minAttachments: "3",
		keywords: ["  hi  ", ""],
		regex: "[",
	});
	assert.equal(f.text, "any");
	assert.deepEqual(f.media, ["image", "video"]);
	assert.equal(f.minAttachments, 3);
	assert.deepEqual(f.keywords, ["hi"]);
	assert.equal(f.regex, null); // invalid regex dropped
});

test("normalizeScopes keeps valid ids and modes", () => {
	const s = ml.normalizeScopes({
		channels: { mode: "allow", ids: ["100000000000000001", "bad"] },
		roles: { mode: "weird", ids: ["100000000000000002"] },
	});
	assert.deepEqual(s.channels, { mode: "allow", ids: ["100000000000000001"] });
	assert.equal(s.roles.mode, "exclude");
	assert.equal(s.categories.ids.length, 0);
});

test("classifyAttachment distinguishes media kinds", () => {
	assert.equal(ml.classifyAttachment({ contentType: "image/png", name: "a.png" }), "image");
	assert.equal(ml.classifyAttachment({ contentType: "image/gif", name: "a.gif" }), "gif");
	assert.equal(ml.classifyAttachment({ contentType: "video/mp4", name: "a.mp4" }), "video");
	assert.equal(ml.classifyAttachment({ contentType: "audio/mpeg", name: "a.mp3" }), "audio");
	assert.equal(ml.classifyAttachment({ contentType: "", name: "notes.txt" }), "file");
});

test("messageShape flags types, links and spoilers", () => {
	const s = shape({
		content: "look https://example.com",
		attachments: [{ contentType: "image/png", name: "a.png" }, { contentType: "video/mp4", name: "b.mp4", spoiler: true }],
	});
	assert.equal(s.hasText, true);
	assert.equal(s.hasLinks, true);
	assert.equal(s.hasAttachments, true);
	assert.equal(s.attachmentCount, 2);
	assert.ok(s.types.has("image"));
	assert.ok(s.types.has("video"));
	assert.ok(s.types.has("spoiler"));
});

test("matchesFilters handles text modes", () => {
	assert.equal(ml.matchesFilters(shape({ content: "hi" }), { text: "required" }), true);
	assert.equal(ml.matchesFilters(shape({}), { text: "required" }), false);
	assert.equal(ml.matchesFilters(shape({ content: "hi" }), { text: "only" }), true);
	assert.equal(
		ml.matchesFilters(shape({ content: "hi", attachments: [{ contentType: "image/png", name: "a.png" }] }), { text: "only" }),
		false,
	);
	assert.equal(ml.matchesFilters(shape({ content: "hi" }), { text: "none" }), false);
	assert.equal(ml.matchesFilters(shape({}), { text: "none" }), true);
});

test("matchesFilters requires ANY selected media type", () => {
	const imageOnly = shape({ attachments: [{ contentType: "image/png", name: "a.png" }] });
	assert.equal(ml.matchesFilters(imageOnly, { media: ["image", "video"] }), true);
	assert.equal(ml.matchesFilters(imageOnly, { media: ["video"] }), false);
});

test("matchesFilters respects author mode, min attachments, keywords and regex", () => {
	assert.equal(ml.matchesFilters(shape({ authorBot: true }), { author: "humans" }), false);
	assert.equal(ml.matchesFilters(shape({ authorBot: true }), { author: "bots" }), true);
	assert.equal(ml.matchesFilters(shape({ attachments: [{}] }), { minAttachments: 2 }), false);
	assert.equal(ml.matchesFilters(shape({ content: "Hello World" }), { keywords: ["world"] }), true);
	assert.equal(ml.matchesFilters(shape({ content: "Hello" }), { keywords: ["world"] }), false);
	assert.equal(ml.matchesFilters(shape({ content: "abc123" }), { regex: "\\d+" }), true);
	assert.equal(ml.matchesFilters(shape({ content: "abc" }), { regex: "\\d+" }), false);
});

const CH = "100000000000000001";
const CH2 = "100000000000000009";
const CAT = "100000000000000005";
const ROLE = "100000000000000002";

test("matchesScopes supports exclude and allow modes", () => {
	const s = shape({ channelId: CH, authorRoleIds: [ROLE] });
	assert.equal(ml.matchesScopes(s, { channels: { mode: "exclude", ids: [CH] } }), false);
	assert.equal(ml.matchesScopes(s, { channels: { mode: "exclude", ids: [CH2] } }), true);
	assert.equal(ml.matchesScopes(s, { channels: { mode: "allow", ids: [CH] } }), true);
	assert.equal(ml.matchesScopes(s, { channels: { mode: "allow", ids: [CH2] } }), false);
	assert.equal(ml.matchesScopes(s, { roles: { mode: "exclude", ids: [ROLE] } }), false);
	// Empty id lists never restrict.
	assert.equal(ml.matchesScopes(s, { channels: { mode: "allow", ids: [] } }), true);
});

test("matchesDestination combines filters and scopes", () => {
	const s = shape({ content: "hi", channelId: CH });
	assert.equal(
		ml.matchesDestination(s, { filters: { text: "required" }, scopes: { channels: { mode: "allow", ids: [CH] } } }),
		true,
	);
	assert.equal(
		ml.matchesDestination(s, { filters: { text: "required" }, scopes: { channels: { mode: "exclude", ids: [CH] } } }),
		false,
	);
});

test("channelCoveredByScopes drives pre-cache decisions", () => {
	assert.equal(ml.channelCoveredByScopes({}, CH, CAT), true);
	assert.equal(ml.channelCoveredByScopes({ channels: { mode: "exclude", ids: [CH] } }, CH, CAT), false);
	assert.equal(ml.channelCoveredByScopes({ channels: { mode: "allow", ids: [CH2] } }, CH, CAT), false);
	assert.equal(ml.channelCoveredByScopes({ categories: { mode: "allow", ids: [CAT] } }, CH2, CAT), true);
});

test("describeFilters summarises a destination", () => {
	const labels = ml.describeFilters({
		filters: { text: "only", media: ["image"], author: "bots", minAttachments: 2 },
		scopes: { channels: { mode: "allow", ids: ["100000000000000001"] } },
	});
	assert.ok(labels.includes("Text-only"));
	assert.ok(labels.includes("Images"));
	assert.ok(labels.includes("Bots/webhooks"));
	assert.ok(labels.includes("2+ attachments"));
	assert.ok(labels.some((l) => l.startsWith("Only 1 channels")));
});

test("presets are well-formed", () => {
	for (const key of ["everything", "media_only", "text_only", "links"]) {
		const preset = ml.PRESETS[key];
		assert.ok(preset && preset.label && preset.destination);
		assert.ok(typeof preset.destination.name === "string");
	}
});
