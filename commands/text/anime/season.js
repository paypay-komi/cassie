const { buildMessage } = require("../../../lib/v2Reply");
const anime = require("../../../lib/anime");

module.exports = {
	commandId: "18d75b49-3ce6-43a8-e587-9051d4c3b2a8",
	name: "season",
	parent: "anime",
	description: "Show a few anime airing this season.",
	usage: "anime season",
	slash: false,
	async execute(message) {
		const result = await anime.seasonNow();
		if (!result.ok && result.error === "down") {
			return message.reply(buildMessage("I couldn't reach the season list just now. Try again in a minute."));
		}
		if (!result.ok) return message.reply(buildMessage("Nothing safe came back for this season."));
		return message.reply(buildMessage(result.text));
	},
};
