// Coverage for the deleted-message logging engine's pure payload builder.
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../lib/deletedMessageLog");

function dest(overrides = {}) {
	return {
		id: "d1",
		guildId: "100000000000000001",
		channelId: "100000000000000002",
		includeAuthor: true,
		includeAuthorId: false,
		includeAvatar: false,
		includeChannel: true,
		includeTimestamp: false,
		includeText: true,
		includeLink: false,
		includeEmbeds: true,
		includeStickers: true,
		includeAttachments: true,
		spoilerMedia: "include",
		...overrides,
	};
}

function snapshot(overrides = {}) {
	return {
		id: "100000000000000009",
		guildId: "100000000000000001",
		channelId: "100000000000000002",
		authorId: "100000000000000003",
		authorTag: "someone",
		authorAvatarUrl: null,
		content: "hello world",
		createdAt: 1700000000000,
		attachments: [],
		embeds: [],
		stickers: [],
		...overrides,
	};
}

test("snapshotHasData detects usable content", () => {
	assert.equal(engine.snapshotHasData(null), false);
	assert.equal(engine.snapshotHasData({}), false);
	assert.equal(engine.snapshotHasData({ authorId: "1" }), true);
	assert.equal(engine.snapshotHasData({ content: "hi" }), true);
	assert.equal(engine.snapshotHasData({ attachments: [{}] }), true);
	assert.equal(engine.snapshotHasData({ content: "   " }), false);
});

test("buildPayload produces a components-v2 payload", () => {
	const payload = engine.buildPayload(dest(), { snapshot: snapshot(), kind: "delete" });
	assert.equal(payload.components.length, 1);
	assert.ok(payload.flags);
	assert.deepEqual(payload.allowedMentions, { parse: [] });
	assert.deepEqual(payload.fileRefs, []);
});

test("cached attachments are referenced as files", () => {
	const payload = engine.buildPayload(dest(), {
		snapshot: snapshot({
			attachments: [
				{
					name: "pic.png",
					contentType: "image/png",
					spoiler: false,
					url: "https://cdn.example/pic.png",
					cached: true,
					filePath: "C:\\tmp\\pic.png",
				},
			],
		}),
		kind: "delete",
	});
	assert.equal(payload.fileRefs.length, 1);
	assert.match(payload.fileRefs[0].name, /pic\.png/);
});

test("uncached attachments are marked not preserved (no file)", () => {
	const payload = engine.buildPayload(dest(), {
		snapshot: snapshot({
			attachments: [
				{ name: "big.mp4", contentType: "video/mp4", spoiler: false, url: "https://cdn.example/big.mp4", cached: false, filePath: null, failed: true },
			],
		}),
		kind: "delete",
	});
	assert.equal(payload.fileRefs.length, 0);
});

test("spoiler media can be ignored", () => {
	const payload = engine.buildPayload(dest({ spoilerMedia: "ignore" }), {
		snapshot: snapshot({
			attachments: [
				{ name: "SPOILER_x.png", contentType: "image/png", spoiler: true, url: "https://cdn.example/x.png", cached: true, filePath: "C:\\tmp\\x.png" },
			],
		}),
		kind: "delete",
	});
	assert.equal(payload.fileRefs.length, 0);
});

test("edit payload includes before/after without throwing", () => {
	const payload = engine.buildPayload(dest(), {
		snapshot: snapshot({ content: "after" }),
		before: snapshot({ content: "before" }),
		kind: "edit",
	});
	assert.equal(payload.components.length, 1);
});
