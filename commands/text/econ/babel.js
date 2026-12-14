const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "298b3d30-51f1-4dd2-9f5d-7a589b5c8fda",
	name: "babel",
	aliases: ["towerbabel"],
	description: "Tower of Babel floor and where unlocks are posted.",
	usage: "babel [channel #channel|off]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "298b3d30-51f1-4dd2-9f5d-7a589b5c8fda",
			name: "babel",
			aliases: ["towerbabel"],
			description: "Tower of Babel floor and where unlocks are posted.",
			usage: "babel [channel #channel|off]",
		}, message, args);
	},
};
