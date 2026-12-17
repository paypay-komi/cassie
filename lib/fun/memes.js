const sharp = require("sharp");
const { framesToGif } = require("./images");

function esc(value) {
	return String(value || "")
		.replace(/[&<>"']/g, (char) => ({
			"&": "&amp;",
			"<": "&lt;",
			">": "&gt;",
			'"': "&quot;",
			"'": "&#39;",
		}[char]))
		.slice(0, 180);
}

function svgText(width, height, lines, { fill = "#3b2414", bg = "#fff7ea", size = 28 } = {}) {
	const body = lines
		.map((line, index) => {
			const y = Math.round(height * ((index + 1) / (lines.length + 1)) + size * 0.3);
			return `<text x="50%" y="${y}" text-anchor="middle" font-size="${size}" font-family="Inter, Noto Sans, sans-serif" fill="${fill}">${esc(line)}</text>`;
		})
		.join("");
	return Buffer.from(
		`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="${bg}"/>${body}</svg>`,
	);
}

async function sized(buffer, max = 480) {
	return sharp(buffer, { animated: false, failOn: "none" })
		.rotate()
		.resize({ width: max, height: max, fit: "inside" })
		.png()
		.toBuffer();
}

async function addCaption(buffer, text) {
	const base = await sized(buffer);
	const meta = await sharp(base).metadata();
	const bar = 72;
	const barPng = await sharp(svgText(meta.width, bar, [text || "hop hop"], { size: 28 })).png().toBuffer();
	return sharp({
		create: { width: meta.width, height: meta.height + bar, channels: 4, background: "#fff7ea" },
	})
		.composite([
			{ input: barPng, top: 0, left: 0 },
			{ input: base, top: bar, left: 0 },
		])
		.png()
		.toBuffer();
}

function captionCrop(luminance, height) {
	const band = Math.max(1, Math.round(height * 0.18));
	const lookedLikeCaption = luminance > 200;
	const crop = lookedLikeCaption ? band : Math.max(1, Math.round(height * 0.12));
	return { crop: Math.min(crop, height - 1), lookedLikeCaption };
}

async function removeCaption(buffer) {
	const meta = await sharp(buffer, { failOn: "none" }).metadata();
	const width = meta.width || 0;
	const height = meta.height || 0;
	if (width < 8 || height < 8) return { error: "small", message: "That picture is too small to crop." };
	const band = Math.max(1, Math.round(height * 0.18));
	const sample = await sharp(buffer)
		.extract({ left: 0, top: 0, width, height: band })
		.resize(1, 1)
		.removeAlpha()
		.raw()
		.toBuffer();
	const luminance = (sample[0] + sample[1] + sample[2]) / 3;
	const decision = captionCrop(luminance, height);
	const out = await sharp(buffer)
		.extract({ left: 0, top: decision.crop, width, height: height - decision.crop })
		.png()
		.toBuffer();
	return {
		buffer: out,
		...decision,
		message: decision.lookedLikeCaption
			? "Nibbled the pale caption strip off the top."
			: "No pale caption showed, so I cropped a short strip off the top anyway.",
	};
}

async function meme(buffer, top, bottom) {
	const base = await sized(buffer);
	const meta = await sharp(base).metadata();
	const bar = 64;
	const topPng = await sharp(svgText(meta.width, bar, [top || " "], { fill: "#fff", bg: "#111", size: 26 })).png().toBuffer();
	const bottomPng = await sharp(svgText(meta.width, bar, [bottom || " "], { fill: "#fff", bg: "#111", size: 26 })).png().toBuffer();
	return sharp({
		create: { width: meta.width, height: meta.height + bar * 2, channels: 4, background: "#111" },
	})
		.composite([
			{ input: topPng, top: 0, left: 0 },
			{ input: base, top: bar, left: 0 },
			{ input: bottomPng, top: bar + meta.height, left: 0 },
		])
		.png()
		.toBuffer();
}

async function poster(buffer, title, subtitle) {
	const base = await sized(buffer, 420);
	const meta = await sharp(base).metadata();
	const margin = 28;
	const footer = 110;
	const width = meta.width + margin * 2;
	const height = meta.height + margin + footer;
	const foot = await sharp(svgText(width, footer, [title || "keep hopping", subtitle || "you are doing fine"], {
		fill: "#fff",
		bg: "#111",
		size: subtitle ? 26 : 30,
	})).png().toBuffer();
	return sharp({
		create: { width, height, channels: 4, background: "#111" },
	})
		.composite([
			{ input: base, top: margin, left: margin },
			{ input: foot, top: margin + meta.height, left: 0 },
		])
		.png()
		.toBuffer();
}

async function speechBubble(buffer, text) {
	const base = await sized(buffer);
	const meta = await sharp(base).metadata();
	const bubbleH = 90;
	const bubble = Buffer.from(
		`<svg width="${meta.width}" height="${bubbleH}" xmlns="http://www.w3.org/2000/svg">
			<rect x="8" y="8" width="${meta.width - 16}" height="58" rx="16" fill="#fff" stroke="#3b2414" stroke-width="3"/>
			<polygon points="${Math.round(meta.width * 0.3)},66 ${Math.round(meta.width * 0.38)},66 ${Math.round(meta.width * 0.28)},86" fill="#fff" stroke="#3b2414" stroke-width="3"/>
			<text x="50%" y="44" text-anchor="middle" font-size="22" font-family="Inter, Noto Sans, sans-serif" fill="#3b2414">${esc(text || "hop hop")}</text>
		</svg>`,
	);
	const bubblePng = await sharp(bubble).png().toBuffer();
	return sharp(base)
		.composite([{ input: bubblePng, top: 8, left: 0 }])
		.png()
		.toBuffer();
}

async function circle(buffer, size) {
	const resized = await sharp(buffer).resize(size, size, { fit: "cover" }).png().toBuffer();
	const mask = Buffer.from(
		`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`,
	);
	return sharp(resized).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
}

async function petpet(buffer) {
	const size = 160;
	const face = await circle(buffer, 112);
	const frames = [];
	for (let i = 0; i < 6; i++) {
		const squish = i % 2 === 0 ? 1 : 0.82;
		const height = Math.round(112 * squish);
		const squished = await sharp(face).resize(112, height, { fit: "fill" }).png().toBuffer();
		const paw = Buffer.from(
			`<svg width="${size}" height="50" xmlns="http://www.w3.org/2000/svg">
				<ellipse cx="80" cy="28" rx="36" ry="16" fill="#f4c7a1" stroke="#8a5a44" stroke-width="3"/>
				<circle cx="58" cy="14" r="8" fill="#f4c7a1" stroke="#8a5a44" stroke-width="2"/>
				<circle cx="80" cy="10" r="8" fill="#f4c7a1" stroke="#8a5a44" stroke-width="2"/>
				<circle cx="102" cy="14" r="8" fill="#f4c7a1" stroke="#8a5a44" stroke-width="2"/>
			</svg>`,
		);
		const pawPng = await sharp(paw).png().toBuffer();
		const top = i % 2 === 0 ? 6 : 22;
		frames.push(
			await sharp({
				create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
			})
				.composite([
					{ input: squished, top: 40 + (112 - height), left: 24 },
					{ input: pawPng, top, left: 0 },
				])
				.png()
				.toBuffer(),
		);
	}
	return framesToGif(frames, { delay: 80, loop: 0 });
}

async function bonkCard(buffer, count) {
	const face = await circle(buffer, 180);
	const label = await sharp(
		svgText(280, 220, ["BONK", `${count} time${count === 1 ? "" : "s"}`], { fill: "#3b2414", bg: "#ffe8c2", size: 36 }),
	).png().toBuffer();
	return sharp({
		create: { width: 500, height: 240, channels: 4, background: "#ffe8c2" },
	})
		.composite([
			{ input: face, top: 30, left: 24 },
			{ input: label, top: 10, left: 210 },
		])
		.png()
		.toBuffer();
}

function nextBonk(count) {
	return (Number(count) || 0) + 1;
}

async function matchAvatars(buffers) {
	if (buffers.length < 2 || buffers.length > 4) {
		return { error: "count", message: "Match 2 to 4 people. Mention them: `c.meme match @a @b`." };
	}
	const size = 140;
	const gap = 24;
	const width = buffers.length * size + (buffers.length - 1) * gap + 40;
	const faces = [];
	for (let i = 0; i < buffers.length; i++) {
		faces.push({ input: await circle(buffers[i], size), top: 40, left: 20 + i * (size + gap) });
	}
	const hearts = Buffer.from(
		`<svg width="${width}" height="220" xmlns="http://www.w3.org/2000/svg">
			<rect width="100%" height="100%" fill="#fff1f4"/>
			<text x="50%" y="28" text-anchor="middle" font-size="20" font-family="Inter, Noto Sans, sans-serif" fill="#a33b55">burrow match</text>
		</svg>`,
	);
	return {
		buffer: await sharp(hearts).composite(faces).png().toBuffer(),
	};
}

async function ejectGif(buffer) {
	const face = await circle(buffer, 72);
	const frames = [];
	for (let i = 0; i < 8; i++) {
		const left = 20 + i * 22;
		const body = Buffer.from(
			`<svg width="240" height="160" xmlns="http://www.w3.org/2000/svg">
				<rect width="240" height="160" fill="#1b1e2a"/>
				<ellipse cx="${70 + i * 18}" cy="96" rx="34" ry="42" fill="#f4c7a1"/>
				<ellipse cx="${58 + i * 18}" cy="78" rx="8" ry="14" fill="#fff"/>
				<ellipse cx="${82 + i * 18}" cy="78" rx="8" ry="14" fill="#fff"/>
				<text x="16" y="28" font-size="18" font-family="Inter, Noto Sans, sans-serif" fill="#ffd7e0">ejected</text>
			</svg>`,
		);
		frames.push(
			await sharp(body)
				.composite([{ input: face, top: 48, left }])
				.png()
				.toBuffer(),
		);
	}
	return framesToGif(frames, { delay: 90, loop: 0 });
}

async function stonks(buffer) {
	const face = await circle(buffer, 96);
	const chart = Buffer.from(
		`<svg width="420" height="240" xmlns="http://www.w3.org/2000/svg">
			<rect width="420" height="240" fill="#0e1a12"/>
			<polyline points="30,180 90,160 140,170 190,110 250,120 310,60 380,40" fill="none" stroke="#3dd68c" stroke-width="6"/>
			<text x="30" y="36" font-size="32" font-family="Inter, Noto Sans, sans-serif" fill="#3dd68c">STONKS</text>
		</svg>`,
	);
	return sharp(chart).composite([{ input: face, top: 120, left: 300 }]).png().toBuffer();
}

const TWEET_THEMES = {
	dark: { bg: "#15202b", fg: "#f7f9f9", mute: "#8b98a5", card: "#1e2732" },
	dim: { bg: "#15202b", fg: "#f7f9f9", mute: "#8899a6", card: "#192734" },
	light: { bg: "#ffffff", fg: "#0f1419", mute: "#536471", card: "#f7f9f9" },
};

function parseTweet(args) {
	const themes = new Set(["dark", "dim", "light"]);
	let theme = "light";
	let verified = false;
	const words = [];
	for (const arg of args) {
		const low = String(arg).toLowerCase();
		if (words.length === 0 && themes.has(low)) {
			theme = low;
			continue;
		}
		if (words.length === 0 && (low === "verified" || low === "check")) {
			verified = true;
			continue;
		}
		words.push(arg);
	}
	return { theme, verified, text: words.join(" ").trim() };
}

async function fakeTweet({ name, handle, text, theme = "light", verified = false, avatar }) {
	const colors = TWEET_THEMES[theme] || TWEET_THEMES.light;
	const check = verified ? " ✓" : "";
	const card = Buffer.from(
		`<svg width="520" height="220" xmlns="http://www.w3.org/2000/svg">
			<rect width="520" height="220" rx="16" fill="${colors.card}"/>
			<text x="96" y="48" font-size="20" font-family="Inter, Noto Sans, sans-serif" fill="${colors.fg}">${esc(name || "bunny")}${check}</text>
			<text x="96" y="72" font-size="16" font-family="Inter, Noto Sans, sans-serif" fill="${colors.mute}">@${esc(handle || "burrow")}</text>
			<text x="28" y="130" font-size="22" font-family="Inter, Noto Sans, sans-serif" fill="${colors.fg}">${esc(text || "hop hop")}</text>
		</svg>`,
	);
	const layers = [];
	if (avatar) layers.push({ input: await circle(avatar, 56), top: 22, left: 24 });
	return sharp(card).composite(layers).png().toBuffer();
}

async function deleteThis(buffer) {
	const base = await sized(buffer, 360);
	const meta = await sharp(base).metadata();
	const chromeH = 48;
	const captionH = 54;
	const width = meta.width + 24;
	const chrome = Buffer.from(
		`<svg width="${width}" height="${chromeH}" xmlns="http://www.w3.org/2000/svg">
			<rect width="100%" height="100%" fill="#2b2d31"/>
			<circle cx="20" cy="24" r="6" fill="#ed4245"/>
			<circle cx="40" cy="24" r="6" fill="#fee75c"/>
			<circle cx="60" cy="24" r="6" fill="#57f287"/>
			<text x="${width - 16}" y="30" text-anchor="end" font-size="16" font-family="Inter, Noto Sans, sans-serif" fill="#fff">delete this</text>
		</svg>`,
	);
	const caption = await sharp(svgText(width, captionH, ["delete this"], { fill: "#fff", bg: "#111", size: 22 })).png().toBuffer();
	return sharp({
		create: { width, height: chromeH + meta.height + captionH, channels: 4, background: "#111" },
	})
		.composite([
			{ input: await sharp(chrome).png().toBuffer(), top: 0, left: 0 },
			{ input: base, top: chromeH, left: 12 },
			{ input: caption, top: chromeH + meta.height, left: 0 },
		])
		.png()
		.toBuffer();
}

const CUSTOM_EMOJI = /<a?:([a-zA-Z0-9_]+):(\d+)>/g;

function twemojiUrl(emoji) {
	const points = [];
	for (const char of emoji) {
		const code = char.codePointAt(0);
		if (code === 0xfe0f) continue;
		points.push(code.toString(16));
	}
	return `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/72x72/${points.join("-")}.png`;
}

function parseEmojiPair(text) {
	const custom = [...String(text || "").matchAll(CUSTOM_EMOJI)];
	if (custom.length >= 2) {
		return custom.slice(0, 2).map((match) => ({
			kind: "custom",
			name: match[1],
			id: match[2],
			url: `https://cdn.discordapp.com/emojis/${match[2]}.${match[0].startsWith("<a:") ? "gif" : "png"}`,
		}));
	}
	const chars = [...String(text || "")].filter((char) => /\p{Extended_Pictographic}/u.test(char));
	if (chars.length < 2) return null;
	return chars.slice(0, 2).map((emoji) => ({
		kind: "unicode",
		emoji,
		url: twemojiUrl(emoji),
	}));
}

async function mixBuffers(left, right) {
	const size = 128;
	const a = await sharp(left, { animated: false, failOn: "none" }).resize(size, size, { fit: "cover" }).ensureAlpha().raw().toBuffer();
	const b = await sharp(right, { animated: false, failOn: "none" }).resize(size, size, { fit: "cover" }).ensureAlpha().raw().toBuffer();
	const out = Buffer.alloc(a.length);
	for (let i = 0; i < a.length; i++) out[i] = Math.round((a[i] + b[i]) / 2);
	return sharp(out, { raw: { width: size, height: size, channels: 4 } }).png().toBuffer();
}

function splitCaption(args) {
	const raw = args.join(" ").trim();
	if (raw.includes("|")) {
		const [top, ...rest] = raw.split("|");
		return { top: top.trim(), bottom: rest.join("|").trim() };
	}
	return { top: raw, bottom: "" };
}

module.exports = {
	esc,
	addCaption,
	captionCrop,
	removeCaption,
	meme,
	poster,
	speechBubble,
	petpet,
	bonkCard,
	nextBonk,
	matchAvatars,
	ejectGif,
	stonks,
	parseTweet,
	fakeTweet,
	TWEET_THEMES,
	deleteThis,
	parseEmojiPair,
	twemojiUrl,
	mixBuffers,
	splitCaption,
};
