"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { extractFixedLinks, hasFixableLink, maskSpoilers } = require("../lib/links");

const first = (s) => extractFixedLinks(s)[0];
const all = (s) => extractFixedLinks(s);

test("rewrites x.com and twitter.com status links", () => {
	assert.strictEqual(first("https://x.com/jack/status/20"), "https://fixupx.com/jack/status/20");
	assert.strictEqual(first("http://twitter.com/jack/status/20"), "https://fixupx.com/jack/status/20");
	assert.strictEqual(first("https://www.twitter.com/jack/statuses/20"), "https://fixupx.com/jack/status/20");
	assert.strictEqual(first("https://mobile.twitter.com/jack/status/20"), "https://fixupx.com/jack/status/20");
	assert.strictEqual(first("https://x.com/i/status/20"), "https://fixupx.com/i/status/20");
	assert.strictEqual(first("https://x.com/i/web/status/20"), "https://fixupx.com/i/status/20");
});

test("strips tracking query and /photo/1 tails from x links", () => {
	assert.strictEqual(first("https://x.com/a_b/status/123?s=20&t=abc"), "https://fixupx.com/a_b/status/123");
	assert.strictEqual(first("https://x.com/a/status/123/photo/2"), "https://fixupx.com/a/status/123");
	assert.strictEqual(first("https://x.com/a/status/123/video/1"), "https://fixupx.com/a/status/123");
});

test("leaves already-fixed hosts and non-status x links alone", () => {
	for (const u of [
		"https://fxtwitter.com/a/status/1",
		"https://vxtwitter.com/a/status/1",
		"https://fixupx.com/a/status/1",
		"https://fixupx.com/x.com/a/status/1",
		"https://x.com/jack",
		"https://x.com/home",
		"https://twitter.com/explore",
	]) {
		assert.deepStrictEqual(all(u), [], u);
		assert.strictEqual(hasFixableLink(u), false, u);
	}
});

test("ignores <angle-bracketed> links", () => {
	assert.deepStrictEqual(all("<https://x.com/jack/status/20>"), []);
	assert.deepStrictEqual(all("<https://www.instagram.com/p/AbCdEf/>"), []);
	assert.deepStrictEqual(all("<https://www.tiktok.com/@u/video/1>"), []);
	assert.deepStrictEqual(all("<https://www.reddit.com/r/x/comments/abc>"), []);
	assert.deepStrictEqual(all("<https://bsky.app/profile/a.bsky.social/post/xyz>"), []);
	assert.deepStrictEqual(all("<https://www.pixiv.net/artworks/1>"), []);
});

test("ignores links inside discord spoilers", () => {
	assert.deepStrictEqual(all("||https://x.com/a/status/9||"), []);
	assert.deepStrictEqual(all("look || https://www.instagram.com/reel/ZzZz || end"), []);
	assert.deepStrictEqual(all("||secret https://www.tiktok.com/@u/video/99 hidden||"), []);
	assert.ok(maskSpoilers("a ||hide|| b").includes("         "));
});

test("fixes a link sitting next to a spoiler, not inside it", () => {
	assert.deepStrictEqual(
		all("||nope|| https://x.com/a/status/9 wow"),
		["https://fixupx.com/a/status/9"],
	);
});

test("handles multiple links, keeps only unique ids, and mixes sites", () => {
	const urls = all(
		"lol https://x.com/a/status/1 and https://twitter.com/a/status/1 again " +
			"https://www.instagram.com/p/Hello123/ " +
			"https://www.tiktok.com/@bun/video/99",
	);
	assert.deepStrictEqual(urls, [
		"https://fixupx.com/a/status/1",
		"https://ddinstagram.com/p/Hello123",
		"https://vxtiktok.com/@bun/video/99",
	]);
});

test("instagram posts, reels, tv, stories, and share links", () => {
	assert.strictEqual(first("https://www.instagram.com/p/AbCdEf/"), "https://ddinstagram.com/p/AbCdEf");
	assert.strictEqual(first("https://instagram.com/reel/AbCdEf/?igsh=zz"), "https://ddinstagram.com/reel/AbCdEf");
	assert.strictEqual(first("https://www.instagram.com/reels/AbCdEf/"), "https://ddinstagram.com/reel/AbCdEf");
	assert.strictEqual(first("https://www.instagram.com/tv/AbCdEf/"), "https://ddinstagram.com/tv/AbCdEf");
	assert.strictEqual(first("https://instagr.am/p/AbCdEf/"), "https://ddinstagram.com/p/AbCdEf");
	assert.strictEqual(
		first("https://www.instagram.com/stories/some.bun/1234567890/"),
		"https://ddinstagram.com/stories/some.bun/1234567890",
	);
	assert.strictEqual(
		first("https://www.instagram.com/share/reel/XyZ123/"),
		"https://ddinstagram.com/share/reel/XyZ123",
	);
	assert.deepStrictEqual(all("https://www.instagram.com/someuser/"), []);
	assert.deepStrictEqual(all("https://kkinstagram.com/p/AbCdEf/"), []);
	assert.deepStrictEqual(all("https://ddinstagram.com/p/AbCdEf/"), []);
});

test("tiktok videos, photos, and short vm/vt/t links", () => {
	assert.strictEqual(
		first("https://www.tiktok.com/@lop.bun/video/1234567890123456789"),
		"https://vxtiktok.com/@lop.bun/video/1234567890123456789",
	);
	assert.strictEqual(
		first("https://www.tiktok.com/@lop.bun/photo/123?_t=zz"),
		"https://vxtiktok.com/@lop.bun/photo/123",
	);
	assert.strictEqual(first("https://vm.tiktok.com/ZMabcdef/"), "https://vm.vxtiktok.com/ZMabcdef");
	assert.strictEqual(first("https://vt.tiktok.com/ZMabcdef"), "https://vt.vxtiktok.com/ZMabcdef");
	assert.strictEqual(first("https://www.tiktok.com/t/ZMabcdef/"), "https://vxtiktok.com/t/ZMabcdef");
	assert.deepStrictEqual(all("https://www.tiktok.com/explore"), []);
	assert.deepStrictEqual(all("https://www.tiktok.com/@lop.bun"), []);
	assert.deepStrictEqual(all("https://vxtiktok.com/@lop.bun/video/1"), []);
	assert.deepStrictEqual(all("https://tnktok.com/@lop.bun/video/1"), []);
});

test("reddit comments, gallery, share, and redd.it shorts", () => {
	assert.strictEqual(
		first("https://www.reddit.com/r/bunnies/comments/abc123/cute_lop/"),
		"https://rxddit.com/r/bunnies/comments/abc123/cute_lop",
	);
	assert.strictEqual(
		first("https://old.reddit.com/r/bunnies/comments/abc123/cute_lop/?utm=1"),
		"https://rxddit.com/r/bunnies/comments/abc123/cute_lop",
	);
	assert.strictEqual(
		first("https://reddit.com/comments/abc123"),
		"https://rxddit.com/comments/abc123",
	);
	assert.strictEqual(
		first("https://www.reddit.com/gallery/abc123"),
		"https://rxddit.com/gallery/abc123",
	);
	assert.strictEqual(
		first("https://www.reddit.com/r/bunnies/s/ShortCode"),
		"https://rxddit.com/r/bunnies/s/ShortCode",
	);
	assert.strictEqual(first("https://redd.it/abc123"), "https://rxddit.com/abc123");
	// same post via reddit.com and redd.it is one sprout
	assert.deepStrictEqual(
		all("https://www.reddit.com/r/bunnies/comments/abc123/x and https://redd.it/abc123"),
		["https://rxddit.com/r/bunnies/comments/abc123/x"],
	);
	assert.deepStrictEqual(all("https://www.reddit.com/r/bunnies/"), []);
	assert.deepStrictEqual(all("https://rxddit.com/r/bunnies/comments/abc123"), []);
});

test("bluesky posts", () => {
	assert.strictEqual(
		first("https://bsky.app/profile/lop.bsky.social/post/3kxyzabc"),
		"https://fxbsky.app/profile/lop.bsky.social/post/3kxyzabc",
	);
	assert.strictEqual(
		first("https://bsky.app/profile/did:plc:abcdefg123/post/3kxyzabc?s=1"),
		"https://fxbsky.app/profile/did:plc:abcdefg123/post/3kxyzabc",
	);
	assert.deepStrictEqual(all("https://bsky.app/profile/lop.bsky.social"), []);
	assert.deepStrictEqual(all("https://fxbsky.app/profile/lop.bsky.social/post/3kxyzabc"), []);
});

test("pixiv artworks and member_illust.php", () => {
	assert.strictEqual(first("https://www.pixiv.net/artworks/123456"), "https://phixiv.net/artworks/123456");
	assert.strictEqual(first("https://www.pixiv.net/en/artworks/123456"), "https://phixiv.net/artworks/123456");
	assert.strictEqual(
		first("https://www.pixiv.net/member_illust.php?mode=medium&illust_id=123456"),
		"https://phixiv.net/artworks/123456",
	);
	assert.strictEqual(
		first("https://pixiv.net/member_illust.php?illust_id=123456&mode=medium"),
		"https://phixiv.net/artworks/123456",
	);
	assert.deepStrictEqual(all("https://www.pixiv.net/users/1"), []);
	assert.deepStrictEqual(all("https://phixiv.net/artworks/123456"), []);
});

test("repeated calls are stable", () => {
	const sample = "https://x.com/a/status/1 https://www.instagram.com/p/AbCdEf/";
	for (let i = 0; i < 4; i++) {
		assert.strictEqual(hasFixableLink(sample), true);
		assert.strictEqual(all(sample).length, 2);
	}
	assert.strictEqual(hasFixableLink(""), false);
	assert.strictEqual(hasFixableLink("nothing here"), false);
});
