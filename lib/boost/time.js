const { DAY_SECONDS, MAX_THRESHOLD_DAYS } = require("./constants");

function toDate(value) {
	if (!value) return null;
	const date = value instanceof Date ? value : new Date(value);
	return Number.isFinite(date.getTime()) ? date : null;
}

function secondsBetween(start, end) {
	const from = toDate(start);
	const to = toDate(end);
	if (!from || !to) return 0;
	return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 1000));
}

function tenureStart(state) {
	const periodStart = toDate(state?.currentPeriodStart);
	const observedSince = toDate(state?.observedSince);
	if (!periodStart) return observedSince;
	if (!observedSince) return periodStart;
	return observedSince.getTime() > periodStart.getTime()
		? observedSince
		: periodStart;
}

function tenureSeconds(state, now = new Date()) {
	const carried = Math.max(0, Number(state?.carriedTenureSeconds) || 0);
	const start = tenureStart(state);
	const active = state?.isBoosting === true && start;
	return carried + (active ? secondsBetween(start, now) : 0);
}

function tenureDays(state, now = new Date()) {
	return Math.floor(tenureSeconds(state, now) / DAY_SECONDS);
}

function addDays(date, days) {
	const base = toDate(date) || new Date();
	const result = new Date(base);
	result.setTime(result.getTime() + Math.max(0, Number(days) || 0) * DAY_SECONDS * 1000);
	return result;
}

function isGraceActive(state, now = new Date()) {
	const graceUntil = toDate(state?.graceUntil);
	return Boolean(graceUntil && graceUntil.getTime() > now.getTime());
}

function formatDuration(seconds) {
	const total = Math.max(0, Math.floor(Number(seconds) || 0));
	if (total < 60) return `${total}s`;
	const minutes = Math.floor(total / 60);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) {
		const remainingMinutes = minutes % 60;
		return remainingMinutes ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
	}
	const days = Math.floor(hours / 24);
	const remainingHours = hours % 24;
	return remainingHours ? `${days}d ${remainingHours}h` : `${days}d`;
}

function formatDays(days) {
	const value = Math.max(0, Math.floor(Number(days) || 0));
	return `${value} ${value === 1 ? "day" : "days"}`;
}

function formatTenure(state, now = new Date()) {
	return formatDuration(tenureSeconds(state, now));
}

function streakKeyFor(value) {
	const date = toDate(value);
	return date ? date.toISOString() : null;
}

function parseThresholdDays(input) {
	if (input === undefined || input === null || input === "") return null;
	const text = String(input).trim().toLowerCase();
	const match = text.match(/^(\d+)\s*(d|day|days|w|week|weeks|mo|month|months|y|year|years)?$/);
	if (!match) return null;
	const amount = Number(match[1]);
	const unit = match[2] || "d";
	let days = amount;
	if (unit === "w" || unit === "week" || unit === "weeks") days = amount * 7;
	if (unit === "mo" || unit === "month" || unit === "months") days = amount * 30;
	if (unit === "y" || unit === "year" || unit === "years") days = amount * 365;
	if (!Number.isInteger(days) || days < 1 || days > MAX_THRESHOLD_DAYS) return null;
	return days;
}

function parseGraceDays(input) {
	if (input === undefined || input === null || input === "") return null;
	const days = Number(input);
	if (!Number.isInteger(days) || days < 0 || days > 30) return null;
	return days;
}

module.exports = {
	toDate,
	secondsBetween,
	tenureSeconds,
	tenureDays,
	addDays,
	isGraceActive,
	formatDuration,
	formatDays,
	formatTenure,
	streakKeyFor,
	parseThresholdDays,
	parseGraceDays,
};
