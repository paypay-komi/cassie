const { buildMessage } = require("../../../lib/v2Reply");
const anime = require("../../../lib/anime");

async function replyLookup(message, query, type) {
	if (!String(query || "").trim()) {
		return message.reply(buildMessage("Usage: `c.anime <title>` or `c.anime manga <title>`."));
	}
	const result = await anime.lookup(query, type);
	if (!result.ok && result.error === "down") {
		return message.reply(buildMessage("I couldn't reach the lookup just now. Try again in a minute."));
	}
	if (!result.ok) {
		return message.reply(buildMessage("I couldn't find a safe match for that. Try a more specific title."));
	}
	return message.reply(buildMessage(result.text));
}

module.exports = {
	commandId: "f6b53927-1ac4-4186-c365-7e3fb2a19086",
	name: "search",
	parent: "anime",
	description: "Search for an anime.",
	usage: "anime <title>",
	slash: false,
	execute(message, args) {
		return replyLookup(message, args.join(" "), "ANIME");
	},
	replyLookup,
};
