const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const { DOG_FACTS, pickFact } = require("../../lib/fun/text");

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
	commandId: "d41a70c0-c8a7-460e-a9e5-b2bea6dc0818",
	name: "dogfact",
	aliases: ["dogfacts"],
	slash: false,
	description: "A dog fact. For a picture too, use c.animal dog.",
	category: CATEGORY,
	usage: "{prefix}dogfact",
	examples: ["{prefix}dogfact"],
	requiredBotPermissions: PERMS,
	execute(message) {
		return message.reply(buildMessage(`🐶 **Dog fact**\n${pickFact(DOG_FACTS, Math.random)}`, ACCENT));
	},
};
