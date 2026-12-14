const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const games = require("../../lib/fun/games");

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
	commandId: "28c07079-b6a7-49ab-b4ec-602e3b8ff9ac",
	name: "hangman",
	aliases: ["burrowhang"],
	slash: false,
	description: "Guess a word one letter at a time.",
	category: CATEGORY,
	usage: "{prefix}hangman [letter]",
	examples: ["{prefix}hangman", "{prefix}hangman e"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const channelId = message.channelId;
		if (!args.length) {
			const started = games.startHangman(channelId, Math.random);
			return message.reply(buildMessage(started.message, ACCENT));
		}
		const result = games.playHangman(channelId, args[0]);
		return message.reply(buildMessage(result.message, ACCENT));
	},
};
