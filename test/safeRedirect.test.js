const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const { safeNextPath } = require(path.join(ROOT, "lib", "safeRedirect.js"));

test("allows same-origin absolute paths", () => {
	assert.equal(safeNextPath("/timezone?token=abc"), "/timezone?token=abc");
	assert.equal(safeNextPath("/dashboard"), "/dashboard");
});

test("blocks protocol-relative and absolute URLs", () => {
	assert.equal(safeNextPath("//evil.example"), "/dashboard");
	assert.equal(safeNextPath("https://evil.example"), "/dashboard");
	assert.equal(safeNextPath("javascript:alert(1)"), "/dashboard");
	assert.equal(safeNextPath("/\\evil.example"), "/dashboard");
});

test("blocks empty, oversized, and auth-loop paths", () => {
	assert.equal(safeNextPath(""), "/dashboard");
	assert.equal(safeNextPath("/" + "a".repeat(600)), "/dashboard");
	assert.equal(safeNextPath("/login?next=/x"), "/dashboard");
	assert.equal(safeNextPath("/auth/discord/callback"), "/dashboard");
});

test("uses the provided fallback", () => {
	assert.equal(safeNextPath(null, ""), "");
	assert.equal(safeNextPath("//evil.example", "/"), "/");
});
