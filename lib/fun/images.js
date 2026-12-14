const sharp = require("sharp");

const STILL = ["blur", "pixelate", "grayscale", "sepia", "invert", "flip", "flop", "magik", "explode", "implode"];
const MOTION = ["spin", "bounce", "globe"];
const GIF_OPS = ["reverse", "freeze", "unfreeze"];
const EFFECTS = [...STILL, ...MOTION, ...GIF_OPS];

function isGifEffect(name) {
	return MOTION.includes(name) || GIF_OPS.includes(name);
}

// sharp's gif `loop` matches Netscape: 0 repeats forever, 1 plays a single time.
async function framesToGif(frames, { delay = 80, loop = 0 } = {}) {
	const delays = Array.isArray(delay) ? delay : frames.map(() => delay);
	return sharp(frames, { join: { animated: true } }).gif({ delay: delays, loop }).toBuffer();
}

async function fitSquare(input, size, background = { r: 0, g: 0, b: 0, alpha: 0 }) {
	return sharp(input)
		.resize(size, size, { fit: "contain", background })
		.ensureAlpha()
		.png()
		.toBuffer();
}

async function readPages(buffer) {
	const meta = await sharp(buffer, { animated: true, failOn: "none" }).metadata();
	const pages = meta.pages || 1;
	const frames = [];
	for (let i = 0; i < pages; i++) {
		frames.push(await sharp(buffer, { page: i, failOn: "none" }).png().toBuffer());
	}
	const delay = Array.isArray(meta.delay) && meta.delay.length === pages
		? meta.delay
		: frames.map(() => 80);
	return { frames, delay, loop: meta.loop || 0, pages };
}

async function pixelate(buffer) {
	const meta = await sharp(buffer).metadata();
	const width = meta.width || 256;
	const height = meta.height || 256;
	return sharp(buffer)
		.resize(Math.max(8, Math.round(width / 14)), Math.max(8, Math.round(height / 14)), { fit: "fill" })
		.resize(width, height, { kernel: "nearest", fit: "fill" })
		.png()
		.toBuffer();
}

async function magik(buffer) {
	// sharp has no liquid-rescale, so this squash-blur-stretch stands in for magik.
	const meta = await sharp(buffer).metadata();
	const width = meta.width || 200;
	const height = meta.height || 200;
	return sharp(buffer)
		.resize(Math.max(8, Math.round(width * 0.32)), Math.max(8, Math.round(height * 0.62)), { fit: "fill" })
		.modulate({ saturation: 1.8, brightness: 1.05 })
		.blur(0.6)
		.resize(width, height, { fit: "fill", kernel: "nearest" })
		.png()
		.toBuffer();
}

// Explode samples closer to the center (pixels appear to push out).
// Implode samples farther out (pixels appear to pull in).
async function radial(buffer, mode) {
	const size = 160;
	const { data, info } = await sharp(buffer)
		.resize(size, size, { fit: "fill" })
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { width, height, channels } = info;
	const out = Buffer.alloc(data.length);
	const cx = (width - 1) / 2;
	const cy = (height - 1) / 2;
	const radius = Math.hypot(cx, cy);
	const power = mode === "explode" ? 1.7 : 0.55;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const dx = x - cx;
			const dy = y - cy;
			const nr = Math.min(1, Math.hypot(dx, dy) / radius);
			const sr = nr === 0 ? 0 : nr ** power;
			const scale = nr === 0 ? 0 : sr / nr;
			const sx = Math.round(cx + dx * scale);
			const sy = Math.round(cy + dy * scale);
			const di = (y * width + x) * channels;
			if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
			const si = (sy * width + sx) * channels;
			out[di] = data[si];
			out[di + 1] = data[si + 1];
			out[di + 2] = data[si + 2];
			out[di + 3] = data[si + 3];
		}
	}
	return sharp(out, { raw: { width, height, channels } }).png().toBuffer();
}

async function spin(buffer) {
	const size = 220;
	const base = await sharp(buffer).resize(160, 160, { fit: "inside" }).png().toBuffer();
	const frames = [];
	for (let i = 0; i < 8; i++) {
		const rotated = await sharp(base)
			.rotate(i * 45, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
			.png()
			.toBuffer();
		frames.push(await fitSquare(rotated, size));
	}
	return framesToGif(frames, { delay: 70, loop: 0 });
}

async function bounce(buffer) {
	const size = 220;
	const sprite = await sharp(buffer).resize(120, 120, { fit: "inside" }).png().toBuffer();
	const meta = await sharp(sprite).metadata();
	const frames = [];
	for (let i = 0; i < 8; i++) {
		const lift = Math.abs((i % 8) - 4) / 4;
		const top = Math.round(16 + lift * 64);
		const left = Math.round((size - meta.width) / 2);
		frames.push(
			await sharp({
				create: {
					width: size,
					height: size,
					channels: 4,
					background: { r: 255, g: 244, b: 230, alpha: 1 },
				},
			})
				.composite([{ input: sprite, left, top }])
				.png()
				.toBuffer(),
		);
	}
	return framesToGif(frames, { delay: 80, loop: 0 });
}

// Wrap the picture around a sphere and spin that sphere on its vertical axis.
async function globe(buffer) {
	const sw = 96;
	const sh = 64;
	const { data, info } = await sharp(buffer)
		.resize(sw, sh, { fit: "fill" })
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const size = 120;
	const frames = [];
	for (let frame = 0; frame < 8; frame++) {
		const theta = (frame / 8) * Math.PI * 2;
		const out = Buffer.alloc(size * size * 4, 0);
		const cx = (size - 1) / 2;
		const cy = (size - 1) / 2;
		const radius = size / 2 - 1;
		for (let y = 0; y < size; y++) {
			for (let x = 0; x < size; x++) {
				const nx = (x - cx) / radius;
				const ny = (y - cy) / radius;
				const z2 = 1 - nx * nx - ny * ny;
				if (z2 < 0) continue;
				const z = Math.sqrt(z2);
				const x1 = nx * Math.cos(theta) + z * Math.sin(theta);
				const z1 = -nx * Math.sin(theta) + z * Math.cos(theta);
				const lon = Math.atan2(x1, z1);
				const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
				const sx = Math.min(sw - 1, Math.max(0, Math.floor(((lon / Math.PI + 1) / 2) * sw)));
				const sy = Math.min(sh - 1, Math.max(0, Math.floor(((-lat / Math.PI) + 0.5) * sh)));
				const si = (sy * sw + sx) * info.channels;
				const di = (y * size + x) * 4;
				out[di] = data[si];
				out[di + 1] = data[si + 1];
				out[di + 2] = data[si + 2];
				out[di + 3] = 255;
			}
		}
		frames.push(await sharp(out, { raw: { width: size, height: size, channels: 4 } }).png().toBuffer());
	}
	return framesToGif(frames, { delay: 90, loop: 0 });
}

async function reverseGif(buffer) {
	const parsed = await readPages(buffer);
	if (parsed.pages < 2) {
		return { error: "not_gif", message: "Reverse needs a hopping gif, not a still picture." };
	}
	const gif = await framesToGif([...parsed.frames].reverse(), {
		delay: [...parsed.delay].reverse(),
		loop: parsed.loop,
	});
	return { buffer: gif };
}

async function setLoop(buffer, loop) {
	const parsed = await readPages(buffer);
	if (parsed.pages < 2) {
		return { error: "not_gif", message: "That picture isn't a gif, so there's no loop to change." };
	}
	return { buffer: await framesToGif(parsed.frames, { delay: parsed.delay, loop }) };
}

async function applyEffect(buffer, name) {
	const effect = String(name || "").toLowerCase();
	if (!EFFECTS.includes(effect)) {
		return { error: "unknown", message: `Unknown effect. Try: ${EFFECTS.join(", ")}.` };
	}
	try {
		if (effect === "blur") return { buffer: await sharp(buffer).blur(6).png().toBuffer(), ext: "png" };
		if (effect === "pixelate") return { buffer: await pixelate(buffer), ext: "png" };
		if (effect === "grayscale") return { buffer: await sharp(buffer).grayscale().png().toBuffer(), ext: "png" };
		if (effect === "sepia") {
			return {
				buffer: await sharp(buffer).flatten({ background: "#fff" }).recomb([
					[0.393, 0.769, 0.189],
					[0.349, 0.686, 0.168],
					[0.272, 0.534, 0.131],
				]).png().toBuffer(),
				ext: "png",
			};
		}
		if (effect === "invert") return { buffer: await sharp(buffer).negate({ alpha: false }).png().toBuffer(), ext: "png" };
		if (effect === "flip") return { buffer: await sharp(buffer).flip().png().toBuffer(), ext: "png" };
		if (effect === "flop") return { buffer: await sharp(buffer).flop().png().toBuffer(), ext: "png" };
		if (effect === "magik") return { buffer: await magik(buffer), ext: "png" };
		if (effect === "explode") return { buffer: await radial(buffer, "explode"), ext: "png" };
		if (effect === "implode") return { buffer: await radial(buffer, "implode"), ext: "png" };
		if (effect === "spin") return { buffer: await spin(buffer), ext: "gif" };
		if (effect === "bounce") return { buffer: await bounce(buffer), ext: "gif" };
		if (effect === "globe") return { buffer: await globe(buffer), ext: "gif" };
		if (effect === "reverse") {
			const result = await reverseGif(buffer);
			return result.error ? result : { ...result, ext: "gif" };
		}
		if (effect === "freeze") {
			const result = await setLoop(buffer, 1);
			return result.error ? result : { ...result, ext: "gif" };
		}
		if (effect === "unfreeze") {
			const result = await setLoop(buffer, 0);
			return result.error ? result : { ...result, ext: "gif" };
		}
	} catch (err) {
		return { error: "image", message: "I couldn't nibble that picture. Try a png, jpg, webp, or gif." };
	}
	return { error: "unknown", message: "Unknown effect." };
}

module.exports = {
	EFFECTS,
	STILL,
	MOTION,
	GIF_OPS,
	isGifEffect,
	framesToGif,
	applyEffect,
	readPages,
};
