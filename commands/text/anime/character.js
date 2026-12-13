const { buildMessage } = require("../../../lib/v2Reply");
const anime = require("../../../lib/anime");

module.exports = {
	commandId: "29e86c5a-4df7-44b9-f698-a162e5d4c3b9",
	name: "character",
	parent: "anime",
	description: "Look up a character.",
	usage: "anime character <name>",
	slash: false,
	async execute(message, args) {
		const result = await anime.character(args.join(" "));
		if (result.error === "query") {
			return message.reply(buildMessage("Usage: `c.anime character <name>`."));
		}
		if (result.error === "down") {
			return message.reply(buildMessage("I couldn't reach the character lookup just now. Try again in a minute."));
		}
		if (!result.ok) return message.reply(buildMessage("I couldn't find that character."));
		return message.reply(buildMessage(result.text));
	},
};
