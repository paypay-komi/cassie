// A small level-up card. SVG is the source of truth; PNG is optional via sharp.

function escapeXml(value) {
	return String(value ?? "").replace(/[&<>"']/g, (c) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		'"': "&quot;",
		"'": "&apos;",
	}[c]));
}

function levelCardSvg({ name = "bunny", level = 0, current = 0, needed = 1 }) {
	const safe = escapeXml(name).slice(0, 40);
	const lvl = Math.max(0, Math.floor(Number(level) || 0));
	const need = Math.max(0, Number(needed) || 0);
	const cur = Math.max(0, Number(current) || 0);
	const ratio = need > 0 ? Math.max(0, Math.min(1, cur / need)) : 1;
	const width = Math.round(ratio * 520);
	return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="220">
  <rect width="800" height="220" rx="28" fill="#FFF6F8"/>
  <rect x="24" y="24" width="752" height="172" rx="22" fill="#F4A7C3"/>
  <text x="56" y="84" font-family="DejaVu Sans, sans-serif" font-size="34" fill="#3B2F2F">${safe}</text>
  <text x="56" y="124" font-family="DejaVu Sans, sans-serif" font-size="22" fill="#3B2F2F">hopped to level ${lvl}</text>
  <rect x="56" y="150" width="520" height="18" rx="9" fill="#FFF6F8"/>
  <rect x="56" y="150" width="${width}" height="18" rx="9" fill="#F5A142"/>
  <text x="600" y="166" font-family="DejaVu Sans, sans-serif" font-size="16" fill="#3B2F2F">🥕</text>
</svg>`;
}

async function levelCardPng(info) {
	const sharp = require("sharp");
	return sharp(Buffer.from(levelCardSvg(info))).png().toBuffer();
}

module.exports = { escapeXml, levelCardSvg, levelCardPng };
