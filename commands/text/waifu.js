const { PermissionsBitField } = require("discord.js");
const { runCrush } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "a4d8e2b7-1c63-4f90-9e25-7b0a6c3d8e14",
	name: "waifu",
	aliases: ["waifusearch"],
	description: "Search waifus, or run a monthly vote board.",
	usage: "waifu <vote|rank|mine|search|random|top|browse> [name]",
	slash: false,
	category: {
		name: "Anime",
		emoji: "🌸",
		description: "Roleplay actions and anime shelves.",
		order: 46,
	},
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],
	execute(message, args) {
		return runCrush(message, args, "waifu");
	},
};
