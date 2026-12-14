const { PermissionsBitField } = require("discord.js");
const { runCrush } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "a4d8e2b7-1c63-4f90-9e25-7b0a6c3d8e14",
	name: "rpwaifu",
	aliases: ["bunnywaifu"],
	description: "Search the waifu shelf, or pin a monthly vote on the burrow board.",
	usage: "rpwaifu <vote|rank|mine|search|random|top|browse> [name]",
	slash: false,
	category: {
		name: "Bunny Anime",
		emoji: "🐰",
		description: "Bunny-flavored roleplay hops and anime shelves.",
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
