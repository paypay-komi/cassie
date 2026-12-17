const { PermissionsBitField } = require("discord.js");
const { runBop } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "7c1e0a4a-6b2d-4f1a-9c33-1a6e5d0b8f21",
	name: "roleplay",
	aliases: ["rp"],
	description: "Roleplay actions: bye, heal, smack, and more.",
	usage: "roleplay <action> [@user] | roleplay counts [@user]",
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
		return runBop(message, args);
	},
};
