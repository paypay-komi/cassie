const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c139cc5d-9796-4ad4-a06c-c6831e16c7f5",
	name: "explore",
	aliases: ["burrowexplore"],
	description: "Explore a field. Some paths can empty your pocket.",
	usage: "explore [zone]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "c139cc5d-9796-4ad4-a06c-c6831e16c7f5",
			name: "explore",
			aliases: ["burrowexplore"],
			description: "Explore a field. Some paths can empty your pocket.",
			usage: "explore [zone]",
		}, message, args);
	},
};
