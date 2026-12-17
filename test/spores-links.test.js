"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { rewriteXLinks, hasPlainXLink } = require("../lib/spores/links");

const fix = (s) => rewriteXLinks(s).text;

test("rewrites x.com and twitter.com status links", () => {
	assert.strictEqual(fix("https://x.com/jack/status/20"), "https://fixupx.com/jack/status/20");
	assert.strictEqual(fix("http://twitter.com/jack/status/20"), "https://fixupx.com/jack/status/20");
	assert.strictEqual(fix("https://www.twitter.com/jack/statuses/20"), "https://fixupx.com/jack/status/20");
	assert.strictEqual(fix("https://mobile.twitter.com/jack/status/20"), "https://fixupx.com/jack/status/20");
});

test("strips tracking query and /photo/1 tails", () => {
	assert.strictEqual(fix("https://x.com/a_b/status/123?s=20&t=abc"), "https://fixupx.com/a_b/status/123");
	assert.strictEqual(fix("https://x.com/a/status/123/photo/2"), "https://fixupx.com/a/status/123");
});

test("leaves already-fixed hosts alone", () => {
	for (const u of [
		"https://fxtwitter.com/a/status/1", "https://vxtwitter.com/a/status/1",
		"https://fixupx.com/a/status/1", "https://fixupx.com/x.com/a/status/1",
		"https://girlcockx.com/a/status/1",
	]) {
		assert.strictEqual(hasPlainXLink(u), false, u);
		assert.strictEqual(fix(u), u);
	}
});

test("ignores non-status x links and <wrapped> links", () => {
	assert.strictEqual(hasPlainXLink("https://x.com/jack"), false);
	assert.strictEqual(hasPlainXLink("https://x.com/home"), false);
	assert.strictEqual(hasPlainXLink("<https://x.com/jack/status/20>"), false);
	assert.strictEqual(hasPlainXLink("nothing here"), false);
});

test("handles multiple links and keeps surrounding text", () => {
	const r = rewriteXLinks("lol https://x.com/a/status/1 and https://twitter.com/b/status/2 !!");
	assert.strictEqual(r.count, 2);
	assert.strictEqual(r.text, "lol https://fixupx.com/a/status/1 and https://fixupx.com/b/status/2 !!");
});

test("keeps spoiler pipes intact", () => {
	assert.strictEqual(fix("||https://x.com/a/status/9||"), "||https://fixupx.com/a/status/9||");
});

test("custom host works; junk host falls back to fixupx.com", () => {
	assert.strictEqual(rewriteXLinks("https://x.com/a/status/1", "fxtwitter.com").text, "https://fxtwitter.com/a/status/1");
	assert.strictEqual(rewriteXLinks("https://x.com/a/status/1", "evil/ .com").text, "https://fixupx.com/a/status/1");
});

test("repeated calls are stable (global regex lastIndex)", () => {
	for (let i = 0; i < 4; i++) assert.strictEqual(hasPlainXLink("https://x.com/a/status/1"), true);
});
