const { PermissionsBitField } = require("discord.js");
const { runCrush } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "c5f17a90-8b24-4e31-a6d2-3f9c0b7e5a62",
	name: "husbando",
	aliases: ["husbandosearch"],
	description: "Search husbandos, or run a monthly vote board.",
	usage: "husbando <vote|rank|mine|search|random|top|browse> [name]",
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
		return runCrush(message, args, "husbando");
	},
};
