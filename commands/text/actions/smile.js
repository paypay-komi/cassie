const { PermissionsBitField } = require("discord.js");
const { handleActionCommand } = require("../../../lib/actionCommandHandler");

module.exports = {

commandId: "aedf7da8-4a3b-49fe-a757-2199b568fc76",
	name: "smile",
	description: "sends a smile gif",
	category: {
		name: "Actions",
		emoji: "🎬",
		description: "Animated action commands.",
		order: 45,
	},
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],
	selfOnly: true,
	selfText: "{author} smiles\n{url}",
	execute(message, args) {
		return handleActionCommand(message, args, this);
	},
};


