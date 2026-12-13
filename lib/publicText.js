/** Short text helpers for messages members will see. */

function clampText(value, max) {
	const text = String(value ?? "").replace(/\s+/g, " ").trim();
	return text.slice(0, max);
}

/** Stop @everyone and @here from pinging when Cassie repeats member text. */
function neuterPings(value) {
	return String(value ?? "").replace(/@(everyone|here)/gi, "@\u200b$1");
}

function escapeXml(value) {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

module.exports = { clampText, neuterPings, escapeXml };
