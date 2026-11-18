const { PermissionsBitField } = require("discord.js");
const { handleActionCommand } = require("../../../lib/actionCommandHandler");

module.exports = {

commandId: "659b0421-e935-4b1a-8c26-a26a7e254b34",
	name: "beckon",
	description: "sends a beckon gif",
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


