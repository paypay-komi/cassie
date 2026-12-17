const { PermissionsBitField } = require("discord.js");
const { runImage } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "e8a0c4d1-2b76-4f58-9c13-6d4e1a0b7f39",
	name: "animepic",
	aliases: ["apic"],
	description: "Anime reaction pictures: neko, waifu, rem, and more.",
	usage: "animepic <neko|nekogif|kemo|waifu|nekotina|rem|shinobu|poi|awoo|fbi|jpose|nani|rero|zawarudo>",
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
		return runImage(message, args);
	},
};
