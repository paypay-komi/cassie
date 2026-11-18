const test = require("node:test");
const assert = require("node:assert/strict");
const chatVision = require("../lib/chatVision");
const goreDetection = require("../lib/goreDetection");
const remoteImage = require("../lib/remoteImage");

function response(probability) {
	return {
		choices: [
			{
				logprobs: {
					content: [
						{
							top_logprobs: [
								{ token: "Yes", logprob: Math.log(probability) },
								{ token: "No", logprob: Math.log(1 - probability) },
							],
						},
					],
				},
			},
		],
	};
}

test("remote image extraction finds embeds and message links without duplicates", () => {
	const links = remoteImage.extractImageUrls({
		content:
			"look https://cdn.example.com/a.png and https://example.com/page",
		embeds: [
			{ image: { url: "https://cdn.example.com/b.jpg" } },
			{ thumbnail: { url: "https://cdn.example.com/a.png" } },
			{ image: { url: "attachment://local.png" } },
		],
	});
	assert.deepEqual(
		links.map((link) => link.url),
		[
			"https://cdn.example.com/b.jpg",
			"https://cdn.example.com/a.png",
			"https://example.com/page",
		],
	);
	assert.equal(links[0].name, "cdn.example.com/b.jpg");
});

test("private and local addresses are rejected", async () => {
	for (const address of [
		"127.0.0.1",
		"10.0.0.1",
		"172.16.0.1",
		"192.168.1.1",
		"169.254.169.254",
		"100.64.0.1",
		"0.0.0.0",
		"224.0.0.1",
		"::1",
		"fc00::1",
		"fe80::1",
		"::ffff:127.0.0.1",
	]) {
		assert.equal(remoteImage.isPrivateAddress(address), true, address);
	}
	assert.equal(remoteImage.isPrivateAddress("8.8.8.8"), false);
	assert.equal(
		remoteImage.isPrivateAddress("2606:4700:4700::1111"),
		false,
	);

	await assert.rejects(
		remoteImage.assertSafeUrl("http://127.0.0.1/a.png"),
		/Private/,
	);
	await assert.rejects(
		remoteImage.assertSafeUrl("http://localhost/a.png"),
		/Local/,
	);
	await assert.rejects(
		remoteImage.assertSafeUrl("ftp://example.com/a.png"),
		/protocol/,
	);
	await assert.rejects(
		remoteImage.assertSafeUrl("https://user:pass@example.com/a.png"),
		/credentials/,
	);
	await assert.rejects(
		remoteImage.assertSafeUrl("http://example.com:8080/a.png"),
		/port/,
	);
});

test("gore scanning checks linked images when attachments are safe", async () => {
	const originalFetchRemote = remoteImage.fetchImageBuffer;
	const originalProcessBuffer = chatVision.processImageBuffer;
	const originalFetch = global.fetch;
	remoteImage.fetchImageBuffer = async () => Buffer.from("image");
	chatVision.processImageBuffer = async (source, name) => ({
		data: "image-data",
		name,
	});

	try {
		global.fetch = async () => ({
			ok: true,
			json: async () => response(0.95),
		});
		const result = await goreDetection.scanMessage(
			{ content: "look https://cdn.example.com/gore.png", embeds: [] },
			{ threshold: 85 },
		);
		assert.equal(result.triggered, true);
		assert.equal(result.source, "link");
		assert.equal(result.percent, 95);
		assert.equal(result.url, "https://cdn.example.com/gore.png");
	} finally {
		remoteImage.fetchImageBuffer = originalFetchRemote;
		chatVision.processImageBuffer = originalProcessBuffer;
		global.fetch = originalFetch;
	}
});
