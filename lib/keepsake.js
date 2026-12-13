const { neuterPings, clampText } = require("./publicText");

const LINK = /channels\/(\d{17,20})\/(\d{17,20})\/(\d{17,20})/;

function parseMessageRef(text) {
	const match = String(text || "").match(LINK);
	if (!match) return null;
	return { guildId: match[1], channelId: match[2], messageId: match[3] };
}

function excerpt(content) {
	const text = neuterPings(clampText(content || "", 180));
	return text || "(no text)";
}

function cleanNote(raw) {
	return neuterPings(clampText(raw || "", 200));
}

module.exports = { parseMessageRef, excerpt, cleanNote };
