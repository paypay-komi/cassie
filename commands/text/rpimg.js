const { PermissionsBitField } = require("discord.js");
const { runImage } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "e8a0c4d1-2b76-4f58-9c13-6d4e1a0b7f39",
	name: "rpimg",
	aliases: ["bunnyimg"],
	description: "Bunny picture hops: neko, waifu, rem, and the rest of the warren album.",
	usage: "rpimg <neko|nekogif|kemo|waifu|nekotina|rem|shinobu|poi|awoo|fbi|jpose|nani|rero|zawarudo>",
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
		return runImage(message, args);
	},
};
