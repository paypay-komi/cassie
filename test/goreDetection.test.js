const test = require("node:test");
const assert = require("node:assert/strict");
const chatVision = require("../lib/chatVision");
const goreDetection = require("../lib/goreDetection");

function response(probability) {
	const yes = Math.log(probability);
	const no = Math.log(1 - probability);
	return {
		choices: [
			{
				logprobs: {
					content: [
						{
							top_logprobs: [
								{ token: " Yes", logprob: yes },
								{ token: " No", logprob: no },
							],
						},
					],
				},
			},
		],
	};
}

test("gore probability is computed from Yes and No token logprobs", () => {
	const probability = goreDetection.parseProbability(response(0.92));
	assert.ok(probability > 0.91 && probability < 0.93);
	assert.equal(
		goreDetection.parseProbability({
			choices: [{ message: { content: "Yes" } }],
		}),
		1,
	);
	assert.equal(
		goreDetection.parseProbability({
			choices: [{ message: { content: "No" } }],
		}),
		0,
	);
	assert.equal(
		goreDetection.parseProbability({
			choices: [{ message: { content: "Maybe" } }],
		}),
		null,
	);
});

test("gore detector uses the configured threshold", async () => {
	assert.equal(goreDetection.thresholdPercent({ threshold: 90 }), 90);
	assert.equal(goreDetection.thresholdPercent({ threshold: 10 }), 50);
	assert.equal(goreDetection.thresholdPercent({ threshold: 200 }), 99);
	assert.equal(goreDetection.thresholdPercent({}), 85);
});

test("gore detector sends the image before the policy prompt", async () => {
	const originalFetch = global.fetch;
	let body;
	global.fetch = async (url, options) => {
		body = JSON.parse(options.body);
		return { ok: true, json: async () => response(0.92) };
	};

	try {
		await goreDetection.detectImage("image-data");
		const content = body.messages[0].content;
		assert.equal(content[0].type, "image_url");
		assert.equal(content[1].type, "text");
		assert.equal(content[1].text, goreDetection.PROMPT);
	} finally {
		global.fetch = originalFetch;
	}
});

test("gore scan triggers above threshold and skips safe images", async () => {
	const originalProcess = chatVision.processImage;
	const originalFetch = global.fetch;
	chatVision.processImage = async (attachment) => ({
		data: "image-data",
		name: attachment.name,
	});

	try {
		global.fetch = async () => ({
			ok: true,
			json: async () => response(0.92),
		});
		const triggered = await goreDetection.scanAttachments(
			[{ name: "graphic.jpg" }],
			{ threshold: 85 },
		);
		assert.equal(triggered.triggered, true);
		assert.equal(triggered.name, "graphic.jpg");
		assert.equal(triggered.percent, 92);
		assert.equal(triggered.threshold, 85);

		global.fetch = async () => ({
			ok: true,
			json: async () => response(0.6),
		});
		const safe = await goreDetection.scanAttachments(
			[{ name: "safe.jpg" }],
			{ threshold: 85 },
		);
		assert.equal(safe, null);
	} finally {
		chatVision.processImage = originalProcess;
		global.fetch = originalFetch;
	}
});

test("gore detector fails open when the local service is unavailable", async () => {
	const originalProcess = chatVision.processImage;
	const originalFetch = global.fetch;
	chatVision.processImage = async (attachment) => ({
		data: "image-data",
		name: attachment.name,
	});

	try {
		global.fetch = async () => ({
			ok: false,
			status: 503,
			text: async () => "offline",
		});
		const result = await goreDetection.scanAttachments(
			[{ name: "graphic.jpg" }],
			{ threshold: 85 },
		);
		assert.equal(result, null);
	} finally {
		chatVision.processImage = originalProcess;
		global.fetch = originalFetch;
	}
});
