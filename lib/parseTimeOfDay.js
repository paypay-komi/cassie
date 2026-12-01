const TIME_12_HOUR = /^(0?[1-9]|1[0-2])(?::([0-5]\d))?\s*([ap])\.?m\.?$/i;
const TIME_24_HOUR = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const TIME_24_HOUR_COMPACT = /^([01]\d|2[0-3])([0-5]\d)$/;

function parseTimeOfDay(input) {
	const value = String(input ?? "")
		.trim()
		.replace(/\s+/g, " ");
	if (!value) return null;

	let match = value.match(TIME_12_HOUR);
	if (match) {
		let hour = Number(match[1]) % 12;
		if (match[3].toLowerCase() === "p") hour += 12;
		return { hour, minute: match[2] ? Number(match[2]) : 0 };
	}

	match = value.match(TIME_24_HOUR) || value.match(TIME_24_HOUR_COMPACT);
	if (!match) return null;

	return { hour: Number(match[1]), minute: Number(match[2]) };
}

function normalizeUtcOffset(offsetMinutes) {
	if (offsetMinutes > 840) return offsetMinutes - 1440;
	if (offsetMinutes < -720) return offsetMinutes + 1440;
	return offsetMinutes;
}

function getUtcOffset(hour, minute, now = new Date()) {
	const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
	return normalizeUtcOffset(hour * 60 + minute - utcMinutes);
}

function formatUtcOffset(offsetMinutes) {
	const sign = offsetMinutes >= 0 ? "+" : "-";
	const absolute = Math.abs(offsetMinutes);
	const hours = String(Math.floor(absolute / 60)).padStart(2, "0");
	const minutes = String(absolute % 60).padStart(2, "0");
	return `UTC${sign}${hours}:${minutes}`;
}

module.exports = {
	formatUtcOffset,
	getUtcOffset,
	normalizeUtcOffset,
	parseTimeOfDay,
};
