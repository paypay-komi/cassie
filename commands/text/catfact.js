const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const { CAT_FACTS, pickFact } = require("../../lib/fun/text");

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
	commandId: "0e630981-fde0-41c1-a5fd-99363379e6f5",
	name: "catfact",
	aliases: ["catfacts"],
	slash: false,
	description: "A cat fact. Pictures stay on c.animal cat.",
	category: CATEGORY,
	usage: "{prefix}catfact",
	examples: ["{prefix}catfact"],
	requiredBotPermissions: PERMS,
	execute(message) {
		return message.reply(buildMessage(`🐱 **Cat fact**\n${pickFact(CAT_FACTS, Math.random)}`, ACCENT));
	},
};
