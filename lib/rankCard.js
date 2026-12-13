const { escapeXml } = require("./publicText");

/** Warm pink used when a member has not picked a color. Original to Cassie. */
const DEFAULT_ACCENT = 0xf2a7c3;

function parseAccent(input) {
	if (input == null) return null;
	const raw = String(input).trim().replace(/^#/, "");
	if (!/^[0-9a-fA-F]{6}$/.test(raw) && !/^[0-9a-fA-F]{3}$/.test(raw)) return null;
	const hex = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
	return Number.parseInt(hex, 16);
}

function accentHex(accent) {
	const n = Number.isInteger(accent) ? accent : DEFAULT_ACCENT;
	return `#${(n & 0xffffff).toString(16).padStart(6, "0")}`;
}

/**
 * Draw a rank card as SVG. Sharp turns this into a PNG locally.
 * The layout is original: ink background, a simple bunny mark, one accent bar.
 */
function buildSvg(data) {
	const accent = accentHex(data.accent);
	const needed = Number(data.needed) || 0;
	const current = Number(data.current) || 0;
	const ratio = needed > 0 ? Math.max(0, Math.min(1, current / needed)) : 0;
	const bar = Math.round(560 * ratio);
	const name = escapeXml(String(data.username || "member").slice(0, 28));
	const level = escapeXml(String(data.level ?? 0));
	const rank = escapeXml(String(data.rank ?? 1));
	const xp = escapeXml(`${current} / ${needed} XP`);
	const total = escapeXml(`${Number(data.total) || 0} total`);

	return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="900" height="260" viewBox="0 0 900 260">
  <rect width="900" height="260" rx="28" fill="#241820"/>
  <ellipse cx="118" cy="78" rx="22" ry="36" fill="${accent}"/>
  <ellipse cx="168" cy="78" rx="22" ry="36" fill="${accent}"/>
  <circle cx="143" cy="128" r="46" fill="#f6e7ef"/>
  <circle cx="128" cy="122" r="5" fill="#241820"/>
  <circle cx="158" cy="122" r="5" fill="#241820"/>
  <path d="M132 140 Q143 150 154 140" fill="none" stroke="#241820" stroke-width="3" stroke-linecap="round"/>
  <text x="230" y="92" fill="#f6e7ef" font-family="DejaVu Sans, sans-serif" font-size="36" font-weight="700">${name}</text>
  <text x="230" y="132" fill="${accent}" font-family="DejaVu Sans, sans-serif" font-size="22">Level ${level}  ·  Rank #${rank}</text>
  <rect x="230" y="164" width="560" height="22" rx="11" fill="#3a2a36"/>
  <rect x="230" y="164" width="${bar}" height="22" rx="11" fill="${accent}"/>
  <text x="230" y="220" fill="#d9c6d0" font-family="DejaVu Sans, sans-serif" font-size="18">${xp}    ${total}</text>
</svg>`;
}

async function renderPng(data) {
	const sharp = require("sharp");
	return sharp(Buffer.from(buildSvg(data))).png().toBuffer();
}

async function getAccent(prisma, userId) {
	const row = await prisma.rankCardPreference.findUnique({ where: { userId } });
	return row?.accent ?? DEFAULT_ACCENT;
}

async function setAccent(prisma, userId, accent) {
	return prisma.rankCardPreference.upsert({
		where: { userId },
		create: { userId, accent },
		update: { accent },
	});
}

async function resetAccent(prisma, userId) {
	await prisma.rankCardPreference.deleteMany({ where: { userId } });
	return DEFAULT_ACCENT;
}

module.exports = {
	DEFAULT_ACCENT,
	parseAccent,
	accentHex,
	buildSvg,
	renderPng,
	getAccent,
	setAccent,
	resetAccent,
};
