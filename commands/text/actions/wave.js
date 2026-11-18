const { PermissionsBitField } = require("discord.js");
const { handleActionCommand } = require("../../../lib/actionCommandHandler");

module.exports = {

commandId: "8c5907f6-d698-44ba-8659-1532ce0f3967",
	name: "wave",
	description: "sends a wave gif",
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
	execute(message, args) {
		return handleActionCommand(message, args, this);
	},
};


