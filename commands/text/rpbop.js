const { PermissionsBitField } = require("discord.js");
const { runBop } = require("../../lib/rpanime/run");

module.exports = {
	commandId: "7c1e0a4a-6b2d-4f1a-9c33-1a6e5d0b8f21",
	name: "rpbop",
	aliases: ["bunnybop"],
	description: "Bunny roleplay hops: bye, heal, smack, and the rest of the burrow book.",
	usage: "rpbop <hop> [@user] | rpbop counts [@user]",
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
		return runBop(message, args);
	},
};
