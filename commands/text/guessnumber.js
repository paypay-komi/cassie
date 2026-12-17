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
	commandId: "cdde3f2c-0ef0-43a9-bbf1-6b84e15a53f6",
	name: "guessnumber",
	aliases: ["numguess"],
	slash: false,
	description: "Guess a hidden number between 1 and 100.",
	category: CATEGORY,
	usage: "{prefix}guessnumber [number]",
	examples: ["{prefix}guessnumber", "{prefix}guessnumber 42"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const channelId = message.channelId;
		if (!args.length) {
			const started = games.startGuess(channelId, Math.random);
			return message.reply(buildMessage(started.message, ACCENT));
		}
		const result = games.playGuess(channelId, args[0]);
		return message.reply(buildMessage(result.message, ACCENT));
	},
};
