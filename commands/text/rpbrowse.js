const { PermissionsBitField } = require("discord.js");
const { runBrowse } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "2f8b6c11-9d44-4a7e-b512-0c3e7a9d4b18",
	name: "rpbrowse",
	aliases: ["burrowbrowse"],
	description: "Random, popular, and trending anime or manga from the warren shelf.",
	usage: "rpbrowse <random|popular|trending> <anime|manga>",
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
		return runBrowse(message, args);
	},
};
