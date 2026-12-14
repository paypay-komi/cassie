const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "15e8ac36-0ed6-4ae1-9887-28a87b715e3d",
	name: "lottery",
	aliases: ["nekoteria"],
	description: "Hourly global carrot lottery.",
	usage: "lottery [buy [count]]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "15e8ac36-0ed6-4ae1-9887-28a87b715e3d",
			name: "lottery",
			aliases: ["nekoteria"],
			description: "Hourly global carrot lottery.",
			usage: "lottery [buy [count]]",
		}, message, args);
	},
};
