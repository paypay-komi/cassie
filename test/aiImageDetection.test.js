const test = require("node:test");
const assert = require("node:assert/strict");
const ai = require("../lib/aiImageDetection");

const PNG_SIGNATURE = Buffer.from([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function pngChunk(type, data) {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length, 0);
	const crc = Buffer.alloc(4);
	return Buffer.concat([length, Buffer.from(type, "latin1"), data, crc]);
}

function pngText(key, value) {
	const data = Buffer.concat([
		Buffer.from(key, "latin1"),
		Buffer.from([0]),
		Buffer.from(value, "latin1"),
	]);
	return pngChunk("tEXt", data);
}

function makePng(textChunks = []) {
	return Buffer.concat([
		PNG_SIGNATURE,
		pngChunk("IHDR", Buffer.alloc(13)),
		...textChunks,
		pngChunk("IEND", Buffer.alloc(0)),
	]);
}

test("detects AUTOMATIC1111 parameters metadata in a PNG", () => {
	const png = makePng([
		pngText(
			"parameters",
			"masterpiece, best quality\nNegative prompt: blurry\nSteps: 20, Sampler: Euler a, CFG scale: 7, Seed: 12345, Size: 512x512",
		),
	]);

	const result = ai.inspectBuffer(png);
	assert.equal(result.percent, 99);
	assert.match(result.reasons.join(", "), /Diffusion sampler parameters/);
});

test("detects C2PA trainedAlgorithmicMedia provenance", () => {
	const result = ai.inspectBuffer(
		Buffer.from("...trainedAlgorithmicMedia...", "latin1"),
	);
	assert.equal(result.percent, 99);
});

test("detects ComfyUI workflow metadata", () => {
	const png = makePng([pngText("workflow", '{"6":{"class_type":"KSampler"}}')]);
	assert.equal(ai.inspectBuffer(png).percent, 99);
});

test("flags common generator tags as medium confidence", () => {
	assert.equal(ai.classifyText("Midjourney v6").percent, 85);
	assert.equal(ai.classifyText("generated with DALL-E 3").percent, 85);
	assert.equal(ai.classifyText("Adobe Firefly export").percent, 85);
});

test("ignores ordinary editing software and clean images", () => {
	assert.equal(ai.classifyText("Adobe Photoshop 25.0").percent, 0);
	assert.equal(ai.inspectBuffer(makePng()).percent, 0);
	assert.equal(ai.inspectBuffer(Buffer.alloc(0)).percent, 0);
});

test("does not false-flag loose words in metadata or raw bytes", () => {
	assert.equal(ai.classifyText("the playground is fun").percent, 0);
	assert.equal(ai.classifyText("flux capacitor charging").percent, 0);
	assert.equal(ai.classifyText("imagination is important").percent, 0);
	assert.equal(
		ai.inspectBuffer(
			Buffer.from("playground flux imagination dale random noise", "latin1"),
		).percent,
		0,
	);
});

test("still matches highly specific raw tokens", () => {
	assert.equal(ai.classifyStrongRaw("...ComfyUI...").percent, 99);
	assert.equal(ai.classifyStrongRaw("trainedAlgorithmicMedia").percent, 99);
	assert.equal(ai.classifyStrongRaw("just a normal string").percent, 0);
});

test("reads JPEG APP segments", () => {
	const payload = Buffer.from("Exif\x00\x00trainedAlgorithmicMedia", "latin1");
	const length = Buffer.alloc(2);
	length.writeUInt16BE(payload.length + 2, 0);
	const jpeg = Buffer.concat([
		Buffer.from([0xff, 0xd8]),
		Buffer.from([0xff, 0xe1]),
		length,
		payload,
		Buffer.from([0xff, 0xd9]),
	]);

	const segments = ai.jpegMetadataSegments(jpeg);
	assert.equal(segments.length, 1);
	assert.match(segments[0], /trainedAlgorithmicMedia/);
	assert.equal(ai.inspectBuffer(jpeg).percent, 99);
});

test("threshold defaults and clamps", () => {
	assert.equal(ai.thresholdPercent(null), 80);
	assert.equal(ai.thresholdPercent({ threshold: 10 }), 50);
	assert.equal(ai.thresholdPercent({ threshold: 200 }), 99);
	assert.equal(ai.thresholdPercent({ threshold: 88 }), 88);
});

test("normalizes probability formats", () => {
	assert.equal(ai.normalizeProbability(0.87), 0.87);
	assert.equal(ai.normalizeProbability(92), 0.92);
	assert.equal(ai.normalizeProbability(-3), 0);
});

test("parses Yes/No vision responses", () => {
	assert.equal(ai.parseYesNoProbability({ choices: [{ text: "Yes" }] }), 1);
	assert.equal(ai.parseYesNoProbability({ choices: [{ text: "No" }] }), 0);
});

test("checkBuffer returns null below threshold", async () => {
	delete process.env.AI_IMAGE_DETECTOR_URL;
	delete process.env.AI_IMAGE_VISION_URL;
	delete process.env.AI_IMAGE_OLLAMA_MODEL;
	process.env.AI_IMAGE_DETECTOR = "off";
	try {
		const result = await ai.checkBuffer(
			Buffer.from("nothing to see here", "latin1"),
			"photo.png",
			80,
		);
		assert.equal(result, null);
	} finally {
		delete process.env.AI_IMAGE_DETECTOR;
	}
});

test("checkBuffer reports a detection above threshold", async () => {
	const result = await ai.checkBuffer(
		makePng([pngText("software", "Midjourney")]),
		"art.png",
		80,
	);
	assert.ok(result);
	assert.equal(result.name, "art.png");
	assert.equal(result.percent, 85);
	assert.equal(result.threshold, 80);
	assert.equal(result.triggered, true);
});

async function withEnv(values, fn) {
	const saved = {};
	for (const key of Object.keys(values)) {
		saved[key] = process.env[key];
		if (values[key] === undefined) delete process.env[key];
		else process.env[key] = values[key];
	}
	try {
		return await fn();
	} finally {
		for (const key of Object.keys(values)) {
			if (saved[key] === undefined) delete process.env[key];
			else process.env[key] = saved[key];
		}
	}
}

test("reads a calibrated verdict from an Ollama decision model", async () => {
	const original = global.fetch;
	global.fetch = async (url) => {
		assert.match(url, /\/v1\/systemone$/);
		return {
			ok: true,
			json: async () => ({ answers: { ai_generated: { noul: 0.93 } } }),
		};
	};
	try {
		const probability = await withEnv(
			{ AI_IMAGE_OLLAMA_MODEL: "d1", AI_IMAGE_DETECTOR: undefined },
			() => ai.detectOllamaProbability(Buffer.from("image")),
		);
		assert.equal(probability, 0.93);
	} finally {
		global.fetch = original;
	}
});

test("reads JSON confidence from an Ollama vision chat model", async () => {
	const original = global.fetch;
	global.fetch = async (url) => {
		assert.match(url, /\/api\/chat$/);
		return {
			ok: true,
			json: async () => ({
				message: { content: '{"ai_generated": true, "confidence": 0.88}' },
			}),
		};
	};
	try {
		const probability = await withEnv(
			{ AI_IMAGE_OLLAMA_MODEL: "gemma3:12b", AI_IMAGE_DETECTOR: undefined },
			() => ai.detectOllamaProbability(Buffer.from("image")),
		);
		assert.equal(probability, 0.88);
	} finally {
		global.fetch = original;
	}
});

test("inverts confidence when an Ollama model answers real", async () => {
	const original = global.fetch;
	global.fetch = async () => ({
		ok: true,
		json: async () => ({
			message: { content: '{"ai_generated": false, "confidence": 0.8}' },
		}),
	});
	try {
		const probability = await withEnv(
			{ AI_IMAGE_OLLAMA_MODEL: "gemma3:12b", AI_IMAGE_DETECTOR: undefined },
			() => ai.detectOllamaProbability(Buffer.from("image")),
		);
		assert.ok(Math.abs(probability - 0.2) < 1e-9);
	} finally {
		global.fetch = original;
	}
});

test("skips Ollama when no model is configured", async () => {
	const original = global.fetch;
	let called = false;
	global.fetch = async () => {
		called = true;
		throw new Error("should not call");
	};
	try {
		const probability = await withEnv(
			{ AI_IMAGE_OLLAMA_MODEL: undefined },
			() => ai.detectOllamaProbability(Buffer.from("image")),
		);
		assert.equal(probability, null);
		assert.equal(called, false);
	} finally {
		global.fetch = original;
	}
});

test("reads a Sightengine genai score", async () => {
	const original = global.fetch;
	global.fetch = async (url) => {
		assert.match(url, /api\.sightengine\.com/);
		return { ok: true, json: async () => ({ status: "success", type: { ai_generated: 0.97 } }) };
	};
	try {
		const probability = await withEnv(
			{ SIGHTENGINE_API_USER: "u", SIGHTENGINE_API_SECRET: "s" },
			() => ai.detectSightengineProbability(Buffer.from("image")),
		);
		assert.equal(probability, 0.97);
	} finally {
		global.fetch = original;
	}
});

test("skips Sightengine without credentials", async () => {
	const original = global.fetch;
	let called = false;
	global.fetch = async () => {
		called = true;
		throw new Error("should not call");
	};
	try {
		const probability = await withEnv(
			{ SIGHTENGINE_API_USER: undefined, SIGHTENGINE_API_SECRET: undefined },
			() => ai.detectSightengineProbability(Buffer.from("image")),
		);
		assert.equal(probability, null);
		assert.equal(called, false);
	} finally {
		global.fetch = original;
	}
});

test("falls back to the local detector when Sightengine fails", async () => {
	const original = global.fetch;
	global.fetch = async (url) => {
		if (String(url).includes("sightengine")) throw new Error("rate limited");
		return { ok: true, json: async () => ({ probability: 0.66 }) };
	};
	try {
		const probability = await withEnv(
			{
				SIGHTENGINE_API_USER: "u",
				SIGHTENGINE_API_SECRET: "s",
				AI_IMAGE_OLLAMA_MODEL: undefined,
				AI_IMAGE_DETECTOR: undefined,
				AI_IMAGE_VISION_URL: undefined,
			},
			() => ai.detectRemoteProbability(Buffer.from("image")),
		);
		assert.equal(probability, 0.66);
	} finally {
		global.fetch = original;
	}
});
