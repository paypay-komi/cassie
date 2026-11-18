const { PermissionsBitField } = require("discord.js");
const { handleActionCommand } = require("../../../lib/actionCommandHandler");

module.exports = {

commandId: "0f005682-b628-48b0-a2cb-4c0c5b8ec841",
	name: "balancegif",
	actionName: "balance",
	description: "sends a balance gif",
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
	selfText: "{author} balances\n{url}",
	execute(message, args) {
		return handleActionCommand(message, args, this);
	},
};


