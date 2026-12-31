const { buildMessage, buildMessageBlocks } = require("../v2Reply");
const { DEFAULT_ACCENT, komiCarrot } = require("./copy");
const community = require("./community");

const category = {
	name: "Automation",
	emoji: "⚙️",
	description: "Server automation, schedules, scripts, and community tools.",
	order: 26,
};

function reply(text, { egg = false, random = Math.random } = {}) {
	const extra = egg ? komiCarrot(random) : "";
	if (!extra) return buildMessage(text, DEFAULT_ACCENT);
	return buildMessageBlocks([text, extra], DEFAULT_ACCENT);
}

function snowflake(token) {
	return String(token || "").match(/\d{17,20}/)?.[0] || null;
}

// Only accept ids of channels or roles that exist in this server.
function channelId(message, token) {
	const id = snowflake(token);
	return id && message.guild?.channels.cache.has(id) ? id : null;
}

function roleId(message, token) {
	const id = snowflake(token);
	return id && message.guild?.roles.cache.has(id) ? id : null;
}

// Match a full id or the short tail shown in lists. An empty token matches nothing.
function findByTail(rows, token) {
	if (!token) return undefined;
	return rows.find((item) => item.id === token) || rows.find((item) => item.id.endsWith(token));
}

function deny(message, flags) {
	if (!message.guild) {
		return message.reply(buildMessage("This command only works in a server."));
	}
	if (!community.configAllowed(flags)) {
		return message.reply(buildMessage("You need Manage Server for that."));
	}
	return null;
}

// hop kept as alias so older call sites keep working during the restyle
module.exports = { category, hop: reply, reply, snowflake, channelId, roleId, findByTail, deny, DEFAULT_ACCENT };
