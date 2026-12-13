const { replyLookup } = require("./search");

module.exports = {
	commandId: "07c64a38-2bd5-4297-d476-8f40c3b2a197",
	name: "manga",
	parent: "anime",
	description: "Search for a manga.",
	usage: "anime manga <title>",
	slash: false,
	execute(message, args) {
		return replyLookup(message, args.join(" "), "MANGA");
	},
};
