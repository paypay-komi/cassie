// Validation shared by the antinuke and antiraid dashboard APIs.
const { parseDuration } = require("./duration");

const SNOWFLAKE = /^\d{17,20}$/;
const DEFAULT_MAX_AGE_DAYS = 7;

function isBlank(value) {
	return value === null || (typeof value === "string" && value.trim() === "");
}

// Accepts a raw user ID or a Discord user mention.
function normalizeUserId(value) {
	const text = String(value ?? "").trim();
	const mention = /^<@!?(\d+)>$/.exec(text);
	const id = mention ? mention[1] : text;
	return SNOWFLAKE.test(id) ? id : null;
}

// Legacy invalid entries that are already stored may stay so the list remains editable.
function normalizeUserIds(list, existing = []) {
	if (!Array.isArray(list)) return { error: "Expected a list of user IDs." };
	const ids = [];
	for (const entry of list) {
		const id = normalizeUserId(entry) || (existing.includes(entry) ? entry : null);
		if (!id) return { error: `"${String(entry).slice(0, 40)}" is not a valid Discord user ID.` };
		if (!ids.includes(id)) ids.push(id);
	}
	return { ids };
}

function parsePositiveInt(value, label, max = 2147483647) {
	if (isBlank(value)) return { value: null };
	const n = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
	if (!Number.isInteger(n) || n < 1 || n > max) return { error: `${label} must be a whole number of at least 1.` };
	return { value: n };
}

function parseWindow(value) {
	if (isBlank(value)) return { value: null };
	const seconds = parseDuration(value);
	if (!Number.isInteger(seconds) || seconds < 1 || seconds > 604800) {
		return { error: "Window must be seconds or a duration like 30s, 5m." };
	}
	return { value: seconds };
}

module.exports = { DEFAULT_MAX_AGE_DAYS, isBlank, normalizeUserId, normalizeUserIds, parsePositiveInt, parseWindow };
