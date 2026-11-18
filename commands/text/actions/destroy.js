const { PermissionsBitField } = require("discord.js");
const { handleActionCommand } = require("../../../lib/actionCommandHandler");

module.exports = {

commandId: "34ecf8cb-84f4-4207-a3bf-a2f272fd3347",
	name: "destroy",
	description: "sends a destroy gif",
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


