const { buildMessage, buildMessageBlocks } = require("../v2Reply");
const { DEFAULT_ACCENT, komiCarrot } = require("./copy");
const community = require("./community");

const category = {
	name: "Automation",
	emoji: "🐰",
	description: "Burrow tools for keeping a server cozy.",
	order: 26,
};

function hop(text, { egg = false, random = Math.random } = {}) {
	const extra = egg ? komiCarrot(random) : "";
	if (!extra) return buildMessage(text, DEFAULT_ACCENT);
	return buildMessageBlocks([text, extra], DEFAULT_ACCENT);
}

function snowflake(token) {
	return String(token || "").match(/\d{17,20}/)?.[0] || null;
}

function deny(message, flags) {
	if (!message.guild) {
		return message.reply(hop("🥕 This burrow command only works inside a server."));
	}
	if (!community.configAllowed(flags)) {
		return message.reply(hop("🥕 You need Manage Server to tend this part of the burrow."));
	}
	return null;
}

module.exports = { category, hop, snowflake, deny, DEFAULT_ACCENT };
