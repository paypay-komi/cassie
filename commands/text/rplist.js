const { PermissionsBitField } = require("discord.js");
const { runList } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "91ab34c0-5e27-4d6f-8a10-6b2c9e1f7d55",
	name: "rplist",
	aliases: ["burrowlist"],
	description: "Pin anime and manga on your personal burrow shelf.",
	usage: "rplist add <anime|manga> <title> | rplist show | rplist status <status> <title> | rplist score <1-10> <title> | rplist remove <title>",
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
		return runList(message, args);
	},
};
