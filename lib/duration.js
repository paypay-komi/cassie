// AI-assisted: shared duration parsing for moderation and automod timeouts.
// Accepts plain seconds, compact forms like "1h30m", and friendly units such
// as "2 hours 15 minutes" or "1d".
const UNIT_SECONDS = Object.freeze({
	s: 1,
	sec: 1,
	secs: 1,
	second: 1,
	seconds: 1,
	m: 60,
	min: 60,
	mins: 60,
	minute: 60,
	minutes: 60,
	h: 3600,
	hr: 3600,
	hrs: 3600,
	hour: 3600,
	hours: 3600,
	d: 86400,
	day: 86400,
	days: 86400,
	w: 604800,
	wk: 604800,
	wks: 604800,
	week: 604800,
	weeks: 604800,
	mo: 2592000,
	mon: 2592000,
	month: 2592000,
	months: 2592000,
	y: 31536000,
	yr: 31536000,
	yrs: 31536000,
	year: 31536000,
	years: 31536000,
});

const TOKEN = /(\d+(?:\.\d+)?)\s*([a-z]+)/g;

function parseDuration(input) {
	if (input === null || input === undefined) return null;
	if (typeof input === "number") {
		if (!Number.isFinite(input) || input < 0) return null;
		return Math.round(input);
	}

	const text = String(input).trim().toLowerCase();
	if (!text) return null;
	if (/^\d+(?:\.\d+)?$/.test(text)) return Math.round(Number(text));

	let total = 0;
	let found = 0;
	let match;
	TOKEN.lastIndex = 0;
	while ((match = TOKEN.exec(text))) {
		const unit = UNIT_SECONDS[match[2]];
		if (!unit) return null;
		total += Number(match[1]) * unit;
		found++;
	}
	if (!found) return null;

	const leftover = text.replace(TOKEN, "").replace(/[\s,]+/g, "");
	if (leftover) return null;

	return Math.round(total);
}

function formatDurationShort(seconds) {
	const value = Math.max(0, Math.floor(Number(seconds) || 0));
	if (!value) return "";
	const units = [
		["d", 86400],
		["h", 3600],
		["m", 60],
		["s", 1],
	];
	const parts = [];
	let left = value;
	for (const [label, size] of units) {
		const amount = Math.floor(left / size);
		if (amount) {
			parts.push(`${amount}${label}`);
			left -= amount * size;
		}
	}
	return parts.join(" ");
}

module.exports = { parseDuration, formatDurationShort, UNIT_SECONDS };
