const {
	ContainerBuilder,
	TextDisplayBuilder,
	MessageFlags,
} = require("discord.js");

function say(text, color = 0x5865f2) {
	const container = new ContainerBuilder().addTextDisplayComponents(
		new TextDisplayBuilder().setContent(String(text)),
	);
	if (color != null) container.setAccentColor(color);
	return {
		components: [container],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	};
}

function panel(text, rows = [], { color = 0x5865f2, users = [] } = {}) {
	const container = new ContainerBuilder().addTextDisplayComponents(
		new TextDisplayBuilder().setContent(String(text)),
	);
	if (color != null) container.setAccentColor(color);
	return {
		components: [container, ...rows],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [], users },
	};
}

const ERR = 0xed4245;
const OK = 0x57f287;

module.exports = { say, panel, ERR, OK };
