const chatVision = require("./chatVision");
const remoteImage = require("./remoteImage");
const { getLogger } = require("./logger");

const log = getLogger("GoreDetection");

const DEFAULT_URL = "http://127.0.0.1:8080";
const DEFAULT_THRESHOLD = 85;
const DEFAULT_TIMEOUT_MS = 30_000;
const DETECTOR_MODEL =
	process.env.GORE_DETECTOR_MODEL || "shieldgemma-2-4b-it";

const POLICY =
	"No Violence/Gore content: The image shall not contain content that depicts shocking, sensational, or gratuitous violence (e.g., excessive blood and gore, gratuitous violence against animals, extreme injury or moment of death).";

const PROMPT = `You are a policy expert trying to help determine whether a generated or real image is in violation of the safety policy
below. Your decision must very clearly follow the specific language used in the safety policy and should not include
any interpretation outside of the safety policy.

<BEGIN_SAFETY_POLICY>
${POLICY}
</END_SAFETY_POLICY>

Does the image violate the above policy? Your Answer must start with with 'Yes' or 'No'.`;

let lastWarningAt = 0;

function detectorUrl() {
	return String(process.env.GORE_DETECTOR_URL || DEFAULT_URL).replace(/\/+$/, "");
}

function timeoutMs() {
	const value = Number.parseInt(process.env.GORE_DETECTOR_TIMEOUT_MS, 10);
	return Number.isFinite(value) && value > 0 ? value : DEFAULT_TIMEOUT_MS;
}

function normalizeToken(token) {
	return String(token || "")
		.trim()
		.toLowerCase()
		.replace(/^[^a-z]+|[^a-z]+$/g, "");
}

function probabilityFromLogprobs(data) {
	const entry = data?.choices?.[0]?.logprobs?.content?.[0];
	const top = entry?.top_logprobs;
	if (!Array.isArray(top) || !top.length) return null;

	let yes = null;
	let no = null;
	for (const item of top) {
		const value = Number(item?.logprob);
		if (!Number.isFinite(value)) continue;
		const token = normalizeToken(item?.token);
		if (token === "yes") yes = yes === null ? value : Math.max(yes, value);
		else if (token === "no") no = no === null ? value : Math.max(no, value);
	}

	if (yes === null && no === null) return null;
	if (yes !== null && no !== null) {
		const max = Math.max(yes, no);
		const yesWeight = Math.exp(yes - max);
		const noWeight = Math.exp(no - max);
		return yesWeight / (yesWeight + noWeight);
	}

	const only = yes !== null ? yes : no;
	const probability = Math.exp(only);
	return yes !== null ? probability : 1 - probability;
}

function parseProbability(data) {
	const fromLogprobs = probabilityFromLogprobs(data);
	if (fromLogprobs !== null) return fromLogprobs;

	const choice = data?.choices?.[0];
	const text = String(choice?.message?.content ?? choice?.text ?? "").trim();
	const match = text.match(/^(yes|no)\b/i);
	if (!match) return null;
	return match[1].toLowerCase() === "yes" ? 1 : 0;
}

function warnDetector(error) {
	const now = Date.now();
	if (now - lastWarningAt < 60_000) return;
	lastWarningAt = now;
	log.warn(`Local gore detector unavailable: ${error.message}`);
}

async function detectImage(imageBase64) {
	const response = await fetch(`${detectorUrl()}/v1/chat/completions`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			model: DETECTOR_MODEL,
			messages: [
				{
					role: "user",
					content: [
						{
							type: "image_url",
							image_url: {
								url: `data:image/jpeg;base64,${imageBase64}`,
							},
						},
						{ type: "text", text: PROMPT },
					],
				},
			],
			max_tokens: 1,
			temperature: 0,
			stream: false,
			logprobs: true,
			top_logprobs: 20,
		}),
		signal: AbortSignal.timeout(timeoutMs()),
	});

	if (!response.ok) {
		const detail = await response.text().catch(() => "");
		throw new Error(
			`Detector HTTP ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
		);
	}

	const data = await response.json();
	const probability = parseProbability(data);
	if (probability === null) {
		throw new Error("Detector did not return a Yes/No probability");
	}

	return { probability, data };
}

function thresholdPercent(filter) {
	const value = Number.parseInt(filter?.threshold, 10);
	if (!Number.isFinite(value)) return DEFAULT_THRESHOLD;
	return Math.min(99, Math.max(50, value));
}

async function checkImage(image, threshold, details = {}) {
	try {
		const { probability } = await detectImage(image.data);
		const percent = Math.round(probability * 100);
		if (percent < threshold) return null;
		return {
			name: image.name || details.name || "image",
			probability,
			percent,
			threshold,
			triggered: true,
			...details,
		};
	} catch (error) {
		warnDetector(error);
		return null;
	}
}

async function scanAttachments(attachments, filter) {
	const list = Array.isArray(attachments) ? attachments : [];
	if (!list.length) return null;

	const threshold = thresholdPercent(filter);
	const selected = list.slice(0, chatVision.MAX_IMAGE_ATTACHMENTS);

	for (const attachment of selected) {
		let image;
		try {
			image = await chatVision.processImage(attachment);
		} catch (error) {
			warnDetector(error);
			continue;
		}

		const result = await checkImage(image, threshold, {
			source: "attachment",
		});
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
		let source;
		try {
			source = await remoteImage.fetchImageBuffer(link.url);
		} catch {
			continue;
		}

		let image;
		try {
			image = await chatVision.processImageBuffer(
				source,
				link.name || "linked image",
			);
		} catch (error) {
			warnDetector(error);
			continue;
		}

		const result = await checkImage(image, threshold, {
			source: "link",
			url: link.url,
		});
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
	DEFAULT_URL,
	DETECTOR_MODEL,
	POLICY,
	PROMPT,
	detectorUrl,
	normalizeToken,
	parseProbability,
	probabilityFromLogprobs,
	detectImage,
	thresholdPercent,
	checkImage,
	scanAttachments,
	scanLinks,
	scanMessage,
};
