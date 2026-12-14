const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "ef77368e-6be0-467b-871a-17d2ca188635",
	name: "stall",
	aliases: ["bunmarket"],
	description: "Player market: list, search, buy, and expand your stall.",
	usage: "stall [list|search|buy|expand]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "ef77368e-6be0-467b-871a-17d2ca188635",
			name: "stall",
			aliases: ["bunmarket"],
			description: "Player market: list, search, buy, and expand your stall.",
			usage: "stall [list|search|buy|expand]",
		}, message, args);
	},
};
