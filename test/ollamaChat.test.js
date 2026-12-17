const test = require("node:test");
const assert = require("node:assert/strict");
const {
	isOllamaTimeoutError,
	ollamaUserFacingError,
	DEFAULT_KEEP_ALIVE,
	normalizeKeepAlive,
} = require("../lib/ollamaChat");

test("normalizeKeepAlive maps string -1 to numeric forever", () => {
	assert.equal(normalizeKeepAlive("-1"), -1);
	assert.equal(normalizeKeepAlive(-1), -1);
	assert.equal(normalizeKeepAlive("10m"), "10m");
	assert.equal(normalizeKeepAlive("0s"), "0s");
	assert.equal(normalizeKeepAlive("nope", "10m"), "10m");
});

test("DEFAULT_KEEP_ALIVE unloads immediately unless env overrides", () => {
	assert.equal(normalizeKeepAlive(undefined, "0s"), "0s");
	assert.equal(normalizeKeepAlive("", "0s"), "0s");
	// Module default follows env when set; otherwise 0s frees VRAM on finish.
	if (!process.env.OLLAMA_KEEP_ALIVE) {
		assert.equal(DEFAULT_KEEP_ALIVE, "0s");
	} else {
		assert.ok(
			DEFAULT_KEEP_ALIVE === -1 ||
				DEFAULT_KEEP_ALIVE === 0 ||
				(typeof DEFAULT_KEEP_ALIVE === "string" &&
					/^-?\d+(\.\d+)?(ns|us|µs|ms|s|m|h)$/i.test(DEFAULT_KEEP_ALIVE)) ||
				(typeof DEFAULT_KEEP_ALIVE === "number" &&
					Number.isFinite(DEFAULT_KEEP_ALIVE)),
			`unexpected keep_alive: ${DEFAULT_KEEP_ALIVE}`,
		);
	}
});

test("isOllamaTimeoutError detects undici headers timeout cause", () => {
	const cause = Object.assign(new Error("Headers Timeout Error"), {
		name: "HeadersTimeoutError",
		code: "UND_ERR_HEADERS_TIMEOUT",
	});
	const err = Object.assign(new TypeError("fetch failed"), { cause });
	assert.equal(isOllamaTimeoutError(err), true);
	assert.match(ollamaUserFacingError(err), /taking too long/i);
});

test("isOllamaTimeoutError ignores unrelated errors", () => {
	assert.equal(isOllamaTimeoutError(new Error("boom")), false);
	assert.match(ollamaUserFacingError(new Error("boom")), /Check Ollama/i);
});
