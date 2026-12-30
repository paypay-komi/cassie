// AI-assisted: detects likely AI-generated images using embedded metadata
// (Stable Diffusion / ComfyUI / NovelAI / C2PA provenance) with optional
// pluggable vision or remote detector endpoints.
const zlib = require("node:zlib");
const chatVision = require("./chatVision");
const remoteImage = require("./remoteImage");
const { getLogger } = require("./logger");
const { withResidency, waitForResidency } = require("./ollamaKeepAlive");
const { configuredGpu } = require("./gpuDevice");

const log = getLogger("AiImageDetection");

const DEFAULT_THRESHOLD = 80;
const MIN_THRESHOLD = 50;
const MAX_THRESHOLD = 99;
const MAX_SCAN_BYTES = 1024 * 1024;
const STRING_SCAN_BYTES = 256 * 1024;
// Local ONNX detector (SMOGY Swin) served by scripts/ai-image-detector.
const DEFAULT_DETECTOR_URL = "http://127.0.0.1:8091/detect";
const DEFAULT_MAX_ATTACHMENTS = 2;
const DEFAULT_CROPS = 3;

const INTERESTING_KEY =
	/(parameter|prompt|workflow|comment|description|software|creator|source|generation|dream|negative|model|hash|c2pa)/i;

const STRONG_SIGNATURES = [
	{ re: /trainedalgorithmicmedia/i, label: "IPTC trainedAlgorithmicMedia" },
	{ re: /automatic1111|stable-diffusion-webui|sd-webui/i, label: "AUTOMATIC1111 metadata" },
	{ re: /\bcomfyui\b/i, label: "ComfyUI metadata" },
	{ re: /\binvokeai\b|\bfooocus\b/i, label: "Local diffusion UI metadata" },
	{ re: /\bnovelai\b/i, label: "NovelAI metadata" },
	{ re: /"class_type"\s*:/i, label: "ComfyUI workflow graph" },
	{ re: /steps\s*:\s*\d+[\s\S]*sampler\s*:/i, label: "Diffusion sampler parameters" },
	{ re: /sampler\s*:[\s\S]*cfg\s*scale\s*:/i, label: "Diffusion sampler parameters" },
	{ re: /software["'\s:=]*stable diffusion/i, label: "Stable Diffusion software tag" },
	{ re: /generator["'\s:=]*stable diffusion/i, label: "Stable Diffusion generator tag" },
];

const MEDIUM_SIGNATURES = [
	{ re: /\bmidjourney\b/i, label: "Midjourney" },
	{ re: /\bdall[\s_-]?e\b/i, label: "DALL-E" },
	{ re: /\badobe firefly\b/i, label: "Adobe Firefly" },
	{ re: /\bleonardo\.?ai\b/i, label: "Leonardo AI" },
	{ re: /\bideogram\b/i, label: "Ideogram" },
	{ re: /\bplayground\s*ai\b/i, label: "Playground AI" },
	{ re: /\b(?:google\s+)?imagen[\s-]?[1-4]\b/i, label: "Google Imagen" },
	{ re: /\bblack forest labs\b/i, label: "FLUX (Black Forest Labs)" },
	{ re: /\bflux(?:\.1)?[\s_-]?(?:dev|pro|schnell|1)\b/i, label: "FLUX" },
	{ re: /\bstable diffusion\b|\bsdxl\b|\bsd3\b/i, label: "Stable Diffusion" },
	{ re: /\bc2pa\b|\bjumbf\b/i, label: "C2PA provenance" },
	{ re: /generated (?:by|with|using) (?:ai|an ai|artificial intelligence)/i, label: "AI generation notice" },
];

// Very specific tokens safe to match against raw bytes (metadata we could not
// structurally parse). Kept substring-only to avoid false positives.
const RAW_STRONG_TOKENS = [
	"trainedalgorithmicmedia",
	"automatic1111",
	"stable-diffusion-webui",
	"sd-webui",
	"comfyui",
	"invokeai",
	"fooocus",
	"novelai",
	'"class_type"',
	"generator:stable diffusion",
	"software:stable diffusion",
];

let lastWarningAt = 0;

function warnDetector(error) {
	const now = Date.now();
	if (now - lastWarningAt < 60_000) return;
	lastWarningAt = now;
	log.warn(`AI image detector unavailable: ${error.message}`);
}

function unique(list) {
	return [...new Set(list.filter(Boolean))];
}

function classifyText(text) {
	const value = String(text || "");
	const strong = [];
	for (const sig of STRONG_SIGNATURES) {
		if (sig.re.test(value)) strong.push(sig.label);
	}
	if (strong.length) {
		const medium = MEDIUM_SIGNATURES.filter((sig) => sig.re.test(value)).map(
			(sig) => sig.label,
		);
		return {
			score: 0.99,
			percent: 99,
			reasons: unique([...strong, ...medium]),
			generator: strong[0],
		};
	}
	const medium = MEDIUM_SIGNATURES.filter((sig) => sig.re.test(value)).map(
		(sig) => sig.label,
	);
	if (medium.length) {
		return {
			score: 0.85,
			percent: 85,
			reasons: unique(medium),
			generator: medium[0],
		};
	}
	return { score: 0, percent: 0, reasons: [], generator: null };
}

// Only used against raw, unparsed bytes — high-specificity tokens so random
// compressed image data cannot trip it.
function classifyStrongRaw(text) {
	const value = String(text || "").toLowerCase();
	if (!value) return { score: 0, percent: 0, reasons: [], generator: null };
	for (const token of RAW_STRONG_TOKENS) {
		if (value.includes(token)) {
			return { score: 0.99, percent: 99, reasons: [token], generator: token };
		}
	}
	return { score: 0, percent: 0, reasons: [], generator: null };
}

function pngTextChunks(buffer) {
	const texts = [];
	const signature = buffer.slice(0, 8).toString("latin1");
	if (signature !== "\x89PNG\r\n\x1a\n") return texts;

	let offset = 8;
	while (offset + 8 <= buffer.length) {
		const length = buffer.readUInt32BE(offset);
		if (length > buffer.length) break;
		const type = buffer.slice(offset + 4, offset + 8).toString("latin1");
		const start = offset + 8;
		const end = start + length;
		if (end > buffer.length) break;
		const data = buffer.slice(start, end);

		if (type === "tEXt") {
			const split = data.indexOf(0);
			if (split > 0) {
				const key = data.slice(0, split).toString("latin1");
				if (INTERESTING_KEY.test(key)) {
					texts.push(data.slice(split + 1).toString("latin1"));
				}
			}
		} else if (type === "iTXt") {
			const split = data.indexOf(0);
			if (split > 0) {
				const key = data.slice(0, split).toString("latin1");
				const compressed = data[split + 1] === 1;
				let cursor = split + 3;
				const languageEnd = data.indexOf(0, cursor);
				if (languageEnd >= 0) cursor = languageEnd + 1;
				const translatedEnd = data.indexOf(0, cursor);
				if (translatedEnd >= 0) cursor = translatedEnd + 1;
				if (INTERESTING_KEY.test(key)) {
					let value = data.slice(cursor);
					if (compressed) {
						try {
							value = zlib.inflateSync(value);
						} catch {
							value = Buffer.alloc(0);
						}
					}
					texts.push(value.toString("utf8"));
				}
			}
		} else if (type === "zTXt") {
			const split = data.indexOf(0);
			if (split > 0) {
				const key = data.slice(0, split).toString("latin1");
				if (INTERESTING_KEY.test(key)) {
					try {
						texts.push(zlib.inflateSync(data.slice(split + 2)).toString("latin1"));
					} catch {
						/* ignore corrupt compressed text */
					}
				}
			}
		} else if (type === "caBX") {
			texts.push("c2pa");
		} else if (type === "eXIf") {
			texts.push(data.toString("latin1"));
		}

		offset = end + 4;
	}
	return texts;
}

function jpegMetadataSegments(buffer) {
	const texts = [];
	if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return texts;

	let offset = 2;
	while (offset + 4 <= buffer.length) {
		if (buffer[offset] !== 0xff) {
			offset++;
			continue;
		}
		const marker = buffer[offset + 1];
		if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
			offset += 2;
			continue;
		}
		if (marker === 0xd9 || marker === 0xda) break;
		const length = buffer.readUInt16BE(offset + 2);
		if (length < 2) break;
		const start = offset + 4;
		const end = offset + 2 + length;
		if (end > buffer.length) break;
		if (marker >= 0xe0 && marker <= 0xef) {
			texts.push(buffer.slice(start, end).toString("latin1"));
		}
		offset = end;
	}
	return texts;
}

function printableStrings(buffer) {
	const slice =
		buffer.length > STRING_SCAN_BYTES
			? buffer.slice(0, STRING_SCAN_BYTES)
			: buffer;
	return slice.toString("latin1").match(/[\x20-\x7e]{5,}/g) || [];
}

function inspectBuffer(buffer) {
	if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
		return { score: 0, percent: 0, reasons: [], generator: null };
	}
	const limited =
		buffer.length > MAX_SCAN_BYTES ? buffer.slice(0, MAX_SCAN_BYTES) : buffer;

	const texts = [
		...pngTextChunks(limited),
		...jpegMetadataSegments(limited),
	].join("\n");
	const result = classifyText(texts);
	if (result.percent > 0) return result;

	// Fall back to highly specific tokens only, so compressed image data
	// cannot produce false positives.
	return classifyStrongRaw(printableStrings(limited).join("\n"));
}

function thresholdPercent(filter) {
	const value = Number.parseInt(filter?.threshold, 10);
	if (!Number.isFinite(value)) return DEFAULT_THRESHOLD;
	return Math.min(MAX_THRESHOLD, Math.max(MIN_THRESHOLD, value));
}

function parseYesNoProbability(data) {
	const entry = data?.choices?.[0]?.logprobs?.content?.[0];
	const top = entry?.top_logprobs;
	if (Array.isArray(top)) {
		let yes = null;
		let no = null;
		for (const item of top) {
			const value = Number(item?.logprob);
			if (!Number.isFinite(value)) continue;
			const token = String(item?.token || "")
				.trim()
				.toLowerCase()
				.replace(/^[^a-z]+|[^a-z]+$/g, "");
			if (token === "yes") yes = yes === null ? value : Math.max(yes, value);
			else if (token === "no") no = no === null ? value : Math.max(no, value);
		}
		if (yes !== null || no !== null) {
			if (yes !== null && no !== null) {
				const max = Math.max(yes, no);
				const y = Math.exp(yes - max);
				const n = Math.exp(no - max);
				return y / (y + n);
			}
			const only = yes !== null ? yes : no;
			const p = Math.exp(only);
			return yes !== null ? p : 1 - p;
		}
	}

	const choice = data?.choices?.[0];
	const text = String(choice?.message?.content ?? choice?.text ?? "").trim();
	const match = text.match(/^(yes|no)\b/i);
	if (!match) return null;
	return match[1].toLowerCase() === "yes" ? 1 : 0;
}

function normalizeProbability(value) {
	const n = Number(value);
	if (!Number.isFinite(n)) return null;
	if (n > 1) return Math.min(1, n / 100);
	return Math.min(1, Math.max(0, n));
}

function remoteEnabled() {
	const flag = String(process.env.AI_IMAGE_DETECTOR ?? "")
		.trim()
		.toLowerCase();
	return !["off", "0", "false", "disabled", "none"].includes(flag);
}

function maxAttachments() {
	const value = Number.parseInt(process.env.AI_IMAGE_MAX_ATTACHMENTS, 10);
	if (Number.isFinite(value) && value > 0) {
		return Math.min(chatVision.MAX_IMAGE_ATTACHMENTS, value);
	}
	return DEFAULT_MAX_ATTACHMENTS;
}

function crops() {
	const value = Number.parseInt(process.env.AI_IMAGE_CROPS, 10);
	if (Number.isFinite(value) && value >= 1) return Math.min(3, value);
	return DEFAULT_CROPS;
}

function pickProbability(data) {
	if (!data || typeof data !== "object") return null;
	const direct = normalizeProbability(
		data.probability ??
			data.score ??
			data.percent ??
			data.aiProbability ??
			data.ai_probability,
	);
	if (direct !== null) return direct;

	const label = String(data.label ?? data.class ?? "").toLowerCase();
	if (label === "ai" || label === "fake" || label === "generated") {
		return normalizeProbability(data.confidence ?? 1);
	}
	if (label === "real" || label === "human" || label === "authentic") {
		const confidence = normalizeProbability(data.confidence);
		return confidence === null ? 0 : 1 - confidence;
	}
	return null;
}

function ollamaConfig() {
	if (!remoteEnabled()) return null;
	const model = String(process.env.AI_IMAGE_OLLAMA_MODEL || "").trim();
	if (!model) return null;
	const base = String(process.env.AI_IMAGE_OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
	return { model, base };
}

function isDecisionModel(model) {
	return /^(d1|clef|clef-flash|nimble|tev1)/i.test(model);
}

const OLLAMA_QUESTION =
	"Is this image AI-generated or AI-edited rather than a real photograph or a human-made artwork?";
const OLLAMA_PROMPT =
	"You are an image forensics classifier. Decide whether the image is AI-generated or AI-edited. " +
	'Reply with JSON only: {"ai_generated": true|false, "confidence": 0.0-1.0, "reasons": ["..."]}.';

async function detectOllamaProbability(buffer) {
	const cfg = ollamaConfig();
	if (!cfg) return null;

	const image = buffer.toString("base64");
	if (isDecisionModel(cfg.model)) {
		await waitForResidency();
		const response = await fetch(`${cfg.base}/v1/systemone`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				model: cfg.model,
				state: "An image posted in a Discord server.",
				images: [image],
				questions: {
					ai_generated: { type: "noul", instructions: OLLAMA_QUESTION },
				},
			}),
			signal: AbortSignal.timeout(60_000),
		});
		if (!response.ok) throw new Error(`Ollama HTTP ${response.status}`);
		const data = await response.json();
		// systemone has no keep_alive — set the model's lifetime separately.
		const generateUrl = `${cfg.base}/api/generate`;
		const lifetime = { model: cfg.model, keep_alive: "0s", prompt: "" };
		const sendLifetime = (body) =>
			fetch(generateUrl, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
		void (configuredGpu() ? withResidency(generateUrl, lifetime).then(sendLifetime) : sendLifetime(lifetime)).catch(
			() => {},
		);
		const answer = data?.answers?.ai_generated;
		return normalizeProbability(answer?.noul ?? answer);
	}

	const response = await fetch(`${cfg.base}/api/chat`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(await withResidency(`${cfg.base}/api/chat`, {
			model: cfg.model,
			// Free VRAM after classification unless CASSIE_GPU is set.
			keep_alive: "0s",
			stream: false,
			format: "json",
			options: { temperature: 0 },
			messages: [{ role: "user", content: OLLAMA_PROMPT, images: [image] }],
		})),
		signal: AbortSignal.timeout(60_000),
	});
	if (!response.ok) throw new Error(`Ollama HTTP ${response.status}`);
	const data = await response.json();
	let parsed;
	try {
		parsed = JSON.parse(data?.message?.content || "");
	} catch {
		return null;
	}
	const confidence = pickProbability(parsed) ?? normalizeProbability(parsed?.confidence);
	if (parsed?.ai_generated === true) return confidence ?? 1;
	if (parsed?.ai_generated === false) return confidence === null ? 0 : 1 - confidence;
	return confidence;
}

function sightengineConfig() {
	const apiUser = String(process.env.SIGHTENGINE_API_USER || "").trim();
	const apiSecret = String(process.env.SIGHTENGINE_API_SECRET || "").trim();
	if (!apiUser || !apiSecret) return null;
	return { apiUser, apiSecret };
}

async function detectSightengineProbability(buffer) {
	const cfg = sightengineConfig();
	if (!cfg) return null;

	const form = new FormData();
	form.append("media", new Blob([buffer]), "image.png");
	form.append("models", "genai");
	form.append("api_user", cfg.apiUser);
	form.append("api_secret", cfg.apiSecret);

	const response = await fetch("https://api.sightengine.com/1.0/check.json", {
		method: "POST",
		body: form,
		signal: AbortSignal.timeout(30_000),
	});
	if (!response.ok) throw new Error(`Sightengine HTTP ${response.status}`);
	const data = await response.json();
	if (data.status !== "success") {
		throw new Error(
			`Sightengine: ${data?.error?.message || data.status || "error"}`,
		);
	}
	return normalizeProbability(data.type?.ai_generated);
}

async function detectDetectorEndpoint(buffer) {
	const remoteUrl = process.env.AI_IMAGE_DETECTOR_URL || DEFAULT_DETECTOR_URL;
	if (!remoteUrl) return null;

	const response = await fetch(remoteUrl, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			image: buffer.toString("base64"),
			crops: crops(),
		}),
		signal: AbortSignal.timeout(30_000),
	});
	if (!response.ok) {
		throw new Error(`Detector HTTP ${response.status}`);
	}
	return pickProbability(await response.json());
}

async function detectVisionEndpoint(buffer) {
	const visionUrl = process.env.AI_IMAGE_VISION_URL;
	if (!visionUrl) return null;

	const base = visionUrl.replace(/\/+$/, "");
	const response = await fetch(`${base}/v1/chat/completions`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			model: process.env.AI_IMAGE_VISION_MODEL || "shieldgemma-2-4b-it",
			messages: [
				{
					role: "user",
					content: [
						{
							type: "image_url",
							image_url: { url: `data:image/jpeg;base64,${buffer.toString("base64")}` },
						},
						{
							type: "text",
							text: "Is this image likely AI-generated or AI-edited? Consider artifacts in hands, text, skin, lighting, symmetry, and background coherence. Answer Yes or No.",
						},
					],
				},
			],
			max_tokens: 1,
			temperature: 0,
			stream: false,
			logprobs: true,
			top_logprobs: 20,
		}),
		signal: AbortSignal.timeout(30_000),
	});
	if (!response.ok) {
		throw new Error(`Vision detector HTTP ${response.status}`);
	}
	return parseYesNoProbability(await response.json());
}

async function detectRemoteProbability(buffer) {
	if (!remoteEnabled()) return null;

	// Try providers in order; a failure (rate limit, offline) falls through.
	const providers = [
		detectSightengineProbability,
		detectOllamaProbability,
		detectDetectorEndpoint,
		detectVisionEndpoint,
	];
	for (const provider of providers) {
		try {
			const probability = await provider(buffer);
			if (probability !== null) return probability;
		} catch (error) {
			warnDetector(error);
		}
	}
	return null;
}

async function checkBuffer(buffer, name, threshold, details = {}) {
	const meta = inspectBuffer(buffer);
	let percent = meta.percent;
	let source = details.source || "attachment";
	const reasons = [...meta.reasons];

	if (percent < threshold) {
		try {
			const remote = await detectRemoteProbability(buffer);
			if (remote !== null) {
				const remotePercent = Math.round(remote * 100);
				if (remotePercent > percent) {
					percent = remotePercent;
					source = "remote";
					reasons.push("Remote detector");
				}
			}
		} catch (error) {
			warnDetector(error);
		}
	}

	if (percent < threshold) return null;

	return {
		name: name || details.name || "image",
		percent,
		threshold,
		triggered: true,
		source,
		reasons: unique(reasons),
		generator: meta.generator,
	};
}

async function scanAttachments(attachments, filter) {
	const list = Array.isArray(attachments) ? attachments : [];
	if (!list.length) return null;

	const threshold = thresholdPercent(filter);
	const selected = list.slice(0, maxAttachments());

	for (const attachment of selected) {
		let buffer;
		try {
			buffer = await chatVision.fetchImage(attachment);
		} catch (error) {
			warnDetector(error);
			continue;
		}
		const result = await checkBuffer(
			buffer,
			attachment.name || "image",
			threshold,
			{ source: "attachment" },
		);
		if (result) return result;
	}
	return null;
}

async function scanLinks(links, filter) {
	const list = Array.isArray(links) ? links : [];
	if (!list.length) return null;

	const threshold = thresholdPercent(filter);
	const selected = list.slice(0, remoteImage.MAX_LINK_IMAGES);

	for (const link of selected) {
		let buffer;
		try {
			buffer = await remoteImage.fetchImageBuffer(link.url);
		} catch {
			continue;
		}
		const result = await checkBuffer(
			buffer,
			link.name || "linked image",
			threshold,
			{ source: "link", url: link.url },
		);
		if (result) return result;
	}
	return null;
}

async function scanMessage(message, filter) {
	const attachments = chatVision.getImageAttachments(message);
	const attachmentUrls = new Set(
		attachments.map((attachment) => attachment.url).filter(Boolean),
	);

	const attachmentTrigger = await scanAttachments(attachments, filter);
	if (attachmentTrigger) return attachmentTrigger;

	const links = remoteImage
		.extractImageUrls(message)
		.filter((link) => !attachmentUrls.has(link.url));
	return scanLinks(links, filter);
}

module.exports = {
	DEFAULT_THRESHOLD,
	MIN_THRESHOLD,
	MAX_THRESHOLD,
	DEFAULT_DETECTOR_URL,
	STRONG_SIGNATURES,
	MEDIUM_SIGNATURES,
	RAW_STRONG_TOKENS,
	classifyText,
	classifyStrongRaw,
	inspectBuffer,
	pngTextChunks,
	jpegMetadataSegments,
	printableStrings,
	thresholdPercent,
	parseYesNoProbability,
	normalizeProbability,
	pickProbability,
	remoteEnabled,
	maxAttachments,
	crops,
	detectOllamaProbability,
	detectSightengineProbability,
	detectDetectorEndpoint,
	detectVisionEndpoint,
	detectRemoteProbability,
	checkBuffer,
	scanAttachments,
	scanLinks,
	scanMessage,
};
