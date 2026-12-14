"use strict";

function parseHex(input) {
	let raw = String(input || "").trim().replace(/^#/, "");
	if (/^[0-9a-f]{3}$/i.test(raw)) raw = raw.split("").map((ch) => ch + ch).join("");
	if (!/^[0-9a-f]{6}$/i.test(raw)) return null;
	const int = parseInt(raw, 16);
	return {
		hex: `#${raw.toUpperCase()}`,
		int,
		r: (int >> 16) & 255,
		g: (int >> 8) & 255,
		b: int & 255,
	};
}

function rgbToHex(r, g, b) {
	const parts = [r, g, b].map((n) => Number(n));
	if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
	const int = (parts[0] << 16) | (parts[1] << 8) | parts[2];
	return parseHex(int.toString(16).padStart(6, "0"));
}

function randomColor(rng = Math.random) {
	const int = Math.floor(rng() * 0x1000000);
	return parseHex(int.toString(16).padStart(6, "0"));
}

module.exports = { parseHex, rgbToHex, randomColor };
