module.exports = {
	commandId: "e5a42816-0fb3-4075-b254-6d2ea1908f75",
	name: "anime",
	description: "Look up an anime, manga, the current season, or a character.",
	usage: "anime <title> | anime manga <title> | anime season | anime character <name>",
	slash: false,
	defaultSubcommand: "search",
	category: {
		name: "Fun",
		emoji: "🎉",
		description: "Fun commands, actions, and entertainment.",
		order: 40,
	},
};
