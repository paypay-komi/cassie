const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const service = require("../lib/goreDetectorService");

test("gore detector restart backoff grows and caps", () => {
	assert.equal(service.restartDelay(0), 5000);
	assert.equal(service.restartDelay(1), 10000);
	assert.equal(service.restartDelay(3), 40000);
	assert.equal(service.restartDelay(4), 60000);
	assert.equal(service.MAX_RESTART_ATTEMPTS, 10);
});

test("apiPort defaults to 8080 and honors GORE_DETECTOR_PORT or URL", () => {
	const savedPort = process.env.GORE_DETECTOR_PORT;
	const savedUrl = process.env.GORE_DETECTOR_URL;
	try {
		delete process.env.GORE_DETECTOR_PORT;
		delete process.env.GORE_DETECTOR_URL;
		assert.equal(service.apiPort(), 8080);
		process.env.GORE_DETECTOR_PORT = "9090";
		assert.equal(service.apiPort(), 9090);
		delete process.env.GORE_DETECTOR_PORT;
		process.env.GORE_DETECTOR_URL = "http://127.0.0.1:8123";
		assert.equal(service.apiPort(), 8123);
		process.env.GORE_DETECTOR_PORT = "not-a-port";
		assert.equal(service.apiPort(), 8123);
	} finally {
		if (savedPort === undefined) delete process.env.GORE_DETECTOR_PORT;
		else process.env.GORE_DETECTOR_PORT = savedPort;
		if (savedUrl === undefined) delete process.env.GORE_DETECTOR_URL;
		else process.env.GORE_DETECTOR_URL = savedUrl;
	}
});

test("the shard manager starts the gore detector the same way as the AI-image detector", () => {
	const sharder = fs.readFileSync(
		path.join(__dirname, "..", "sharder.js"),
		"utf8",
	);
	assert.match(sharder, /aiImageDetector\.start\(\)/);
	assert.match(sharder, /goreDetector\.start\(\)/);
	assert.match(sharder, /lib\/goreDetectorService/);
});
