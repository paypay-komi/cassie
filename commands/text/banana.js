const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const { bananaCm, bananaLine } = require("../../lib/fun/text");

const ACCENT = 0xff8c42;
const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};
const PERMS = [
	PermissionsBitField.Flags.SendMessages,
	PermissionsBitField.Flags.ReadMessageHistory,
	PermissionsBitField.Flags.EmbedLinks,
];

module.exports = {
	commandId: "4a2c69df-ce05-4621-90fd-0f7fdf4bde34",
	name: "banana",
	aliases: ["bananameasure"],
	slash: false,
	description: "A silly banana measure.",
	category: CATEGORY,
	usage: "{prefix}banana [@user]",
	examples: ["{prefix}banana", "{prefix}banana @friend"],
	requiredBotPermissions: PERMS,
	execute(message) {
		const target = message.mentions?.users?.first?.() || message.author;
		const cm = bananaCm(target.id);
		return message.reply(buildMessage(`🍌 **${target.username}** measures **${cm}cm**. That's ${bananaLine(cm)}`, ACCENT));
	},
};
