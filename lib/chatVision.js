const { Buffer } = require("node:buffer");
const sharp = require("sharp");
const { getLogger } = require("./logger");

const log = getLogger("ChatVision");

const MAX_IMAGE_ATTACHMENTS = 4;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600;
const MAX_INPUT_PIXELS = 40_000_000;
const FETCH_TIMEOUT_MS = 20_000;
const SUPPORTED_TYPES = new Set([
	"image/png",
	"image/jpeg",
	"image/jpg",
	"image/webp",
	"image/gif",
]);
const SUPPORTED_EXTENSIONS = /\.(png|jpe?g|webp|gif)$/i;

function isImageAttachment(attachment) {
	if (!attachment?.url) return false;
	const type = attachment.contentType?.toLowerCase().split(";")[0].trim();
	if (type && type !== "application/octet-stream") {
		return SUPPORTED_TYPES.has(type);
	}
	return SUPPORTED_EXTENSIONS.test(attachment.name || "");
}

function getImageAttachments(message) {
	return [...(message?.attachments?.values?.() || [])].filter(
		isImageAttachment,
	);
}

async function fetchImage(attachment) {
	if (Number(attachment.size) > MAX_IMAGE_BYTES) {
		throw new Error(
			`Image is too large (max ${MAX_IMAGE_BYTES / 1024 / 1024} MB)`,
		);
	}

	const response = await fetch(attachment.url, {
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
	});
	if (!response.ok) {
		throw new Error(`Download failed (HTTP ${response.status})`);
	}

	const buffer = Buffer.from(await response.arrayBuffer());
	if (buffer.length > MAX_IMAGE_BYTES) {
		throw new Error(
			`Image is too large (max ${MAX_IMAGE_BYTES / 1024 / 1024} MB)`,
		);
	}
	return buffer;
}

async function processImageBuffer(source, name) {
	const { data, info } = await sharp(source, {
		animated: false,
		limitInputPixels: MAX_INPUT_PIXELS,
	})
		.rotate()
		.resize({
			width: MAX_IMAGE_DIMENSION,
			height: MAX_IMAGE_DIMENSION,
			fit: "inside",
			withoutEnlargement: true,
		})
		.flatten({ background: "#ffffff" })
		.jpeg({ quality: 85, chromaSubsampling: "4:2:0" })
		.toBuffer({ resolveWithObject: true });

	return {
		data: data.toString("base64"),
		name,
		width: info.width,
		height: info.height,
		bytes: info.size,
	};
}

async function processImage(attachment) {
	const source = await fetchImage(attachment);
	return processImageBuffer(source, attachment.name);
}

async function prepareImageAttachments(attachments) {
	const selected = attachments.slice(0, MAX_IMAGE_ATTACHMENTS);
	const skipped = Math.max(0, attachments.length - selected.length);
	const results = await Promise.allSettled(selected.map(processImage));
	const images = [];
	const errors = [];

	for (let i = 0; i < results.length; i++) {
		const result = results[i];
		if (result.status === "fulfilled") {
			images.push(result.value);
			continue;
		}
		const name = selected[i].name || "image";
		const reason = result.reason?.message || "Unknown error";
		log.warn(`Failed to process image "${name}": ${reason}`);
		errors.push({ name, reason });
	}

	return { images, errors, skipped };
}

module.exports = {
	MAX_IMAGE_ATTACHMENTS,
	MAX_IMAGE_BYTES,
	MAX_IMAGE_DIMENSION,
	getImageAttachments,
	isImageAttachment,
	fetchImage,
	processImage,
	processImageBuffer,
	prepareImageAttachments,
};
