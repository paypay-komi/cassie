const { PermissionsBitField } = require("discord.js");
const { handleActionCommand } = require("../../../lib/actionCommandHandler");

module.exports = {

commandId: "072ec59b-dec6-49d7-a44e-c32b36708e15",
	name: "slam",
	description: "sends a slam gif",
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


