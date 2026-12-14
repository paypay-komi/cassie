const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c2627892-146a-4fa0-a462-7330883338d7",
	name: "adventure",
	aliases: ["burrowadv"],
	description: "Adventure a cavern or the Babel stair.",
	usage: "adventure [zone]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "c2627892-146a-4fa0-a462-7330883338d7",
			name: "adventure",
			aliases: ["burrowadv"],
			description: "Adventure a cavern or the Babel stair.",
			usage: "adventure [zone]",
		}, message, args);
	},
};
