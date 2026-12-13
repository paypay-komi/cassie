const parseTime = require("./parseTime");

const MAX_SECONDS = 21_600;

function parseSlowmode(token) {
	if (token == null || token === "" || /^(off|none|reset)$/i.test(token)) return 0;
	if (/^\d+$/.test(token)) {
		const seconds = Number(token);
		if (seconds < 0 || seconds > MAX_SECONDS) return null;
		return seconds;
	}
	const ms = parseTime(String(token));
	if (ms == null) return null;
	const seconds = Math.round(ms / 1000);
	if (seconds < 0 || seconds > MAX_SECONDS) return null;
	return seconds;
}

module.exports = { MAX_SECONDS, parseSlowmode };
