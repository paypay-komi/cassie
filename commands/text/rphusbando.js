const { PermissionsBitField } = require("discord.js");
const { runCrush } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "c5f17a90-8b24-4e31-a6d2-3f9c0b7e5a62",
	name: "rphusbando",
	aliases: ["bunnyhusbando"],
	description: "Search the husbando shelf, or pin a monthly vote on the burrow board.",
	usage: "rphusbando <vote|rank|mine|search|random|top|browse> [name]",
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
		return runCrush(message, args, "husbando");
	},
};
