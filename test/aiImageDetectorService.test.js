const test = require("node:test");
const assert = require("node:assert/strict");
const service = require("../lib/aiImageDetectorService");

test("detector restart backoff grows and caps", () => {
	assert.equal(service.restartDelay(0), 5000);
	assert.equal(service.restartDelay(1), 10000);
	assert.equal(service.restartDelay(3), 40000);
	assert.equal(service.restartDelay(4), 60000);
	assert.equal(service.restartDelay(9), 60000);
	assert.equal(service.MAX_RESTART_ATTEMPTS, 10);
});

test("apiPort defaults to 8091 and honors AI_IMAGE_API_PORT", () => {
	const saved = process.env.AI_IMAGE_API_PORT;
	try {
		delete process.env.AI_IMAGE_API_PORT;
		assert.equal(service.apiPort(), 8091);
		process.env.AI_IMAGE_API_PORT = "9099";
		assert.equal(service.apiPort(), 9099);
		process.env.AI_IMAGE_API_PORT = "not-a-port";
		assert.equal(service.apiPort(), 8091);
	} finally {
		if (saved === undefined) delete process.env.AI_IMAGE_API_PORT;
		else process.env.AI_IMAGE_API_PORT = saved;
	}
});
