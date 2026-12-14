const { AttachmentBuilder } = require("discord.js");
const { embed } = require("../games/gameKit");
const { buildMessage, buildPanel } = require("../v2Reply");

// Carrot orange for the new fun commands. gameKit still builds the embed.
const BUNNY = 0xff8c42;

const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};

const PERMS = ["SendMessages", "ReadMessageHistory", "EmbedLinks"];
const FILE_PERMS = [...PERMS, "AttachFiles"];

function say(body) {
	return buildMessage(String(body), BUNNY);
}

function panel(body, rows, users = []) {
	return buildPanel(String(body), rows, { color: BUNNY, users });
}

function imageReply({ title, description, file, filename }) {
	const card = embed(`🐰 ${title}`, description, BUNNY);
	card.setFooter({ text: "thump thump · cassie" });
	const attachment = new AttachmentBuilder(file, { name: filename });
	card.setImage(`attachment://${filename}`);
	return {
		embeds: [card],
		files: [attachment],
		allowedMentions: { parse: [] },
	};
}

function needGuild(message) {
	if (!message.guildId) return "🥕 This one only works in a server burrow, not in DMs.";
	return null;
}

module.exports = {
	BUNNY,
	CATEGORY,
	PERMS,
	FILE_PERMS,
	say,
	panel,
	imageReply,
	needGuild,
};
