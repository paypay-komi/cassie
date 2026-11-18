const { PermissionsBitField } = require("discord.js");
const { handleActionCommand } = require("../../../lib/actionCommandHandler");

module.exports = {

commandId: "f91ffd2b-22c4-492a-8449-31e9c2dcad96",
	name: "hug",
	description: "sends a hug gif",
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
	requiresTarget: true,
	execute(message, args) {
		return handleActionCommand(message, args, this);
	},
};


