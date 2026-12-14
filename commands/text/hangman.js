const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const games = require("../../lib/fun/games");

module.exports = {
	commandId: "28c07079-b6a7-49ab-b4ec-602e3b8ff9ac",
	name: "hangman",
	aliases: ["burrowhang"],
	slash: false,
	description: "Guess a burrow word one letter at a time.",
	category: CATEGORY,
	usage: "{prefix}hangman [letter]",
	examples: ["{prefix}hangman", "{prefix}hangman e"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const channelId = message.channelId;
		if (!args.length) {
			const started = games.startHangman(channelId, Math.random);
			return message.reply(say(started.message));
		}
		const result = games.playHangman(channelId, args[0]);
		return message.reply(say(result.message));
	},
};
