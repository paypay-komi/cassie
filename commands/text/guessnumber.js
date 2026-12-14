const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const games = require("../../lib/fun/games");

module.exports = {
	commandId: "cdde3f2c-0ef0-43a9-bbf1-6b84e15a53f6",
	name: "guessnumber",
	aliases: ["numguess"],
	slash: false,
	description: "Dig for a hidden number between 1 and 100.",
	category: CATEGORY,
	usage: "{prefix}guessnumber [number]",
	examples: ["{prefix}guessnumber", "{prefix}guessnumber 42"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const channelId = message.channelId;
		if (!args.length) {
			const started = games.startGuess(channelId, Math.random);
			return message.reply(say(started.message));
		}
		const result = games.playGuess(channelId, args[0]);
		return message.reply(say(result.message));
	},
};
