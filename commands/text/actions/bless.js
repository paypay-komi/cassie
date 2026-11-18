const { PermissionsBitField } = require("discord.js");
const { handleActionCommand } = require("../../../lib/actionCommandHandler");

module.exports = {

commandId: "4a4c87e9-7155-4fff-ad3e-6fb9c115173e",
	name: "bless",
	description: "sends a bless gif",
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


