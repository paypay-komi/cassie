const { PermissionsBitField } = require("discord.js");
const { runList } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "91ab34c0-5e27-4d6f-8a10-6b2c9e1f7d55",
	name: "myshelf",
	aliases: ["animeshelfme"],
	description: "Save anime and manga on your personal shelf.",
	usage: "myshelf add <anime|manga> <title> | myshelf show | myshelf status <status> <title> | myshelf score <1-10> <title> | myshelf remove <title>",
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
		return runList(message, args);
	},
};
