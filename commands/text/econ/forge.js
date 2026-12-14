const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "16fcdc4d-a49c-4709-945c-bc61e18cfe6f",
	name: "forge",
	aliases: ["craftmix"],
	description: "List forge recipes and mix items together.",
	usage: "forge [mix <recipe>]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "16fcdc4d-a49c-4709-945c-bc61e18cfe6f",
			name: "forge",
			aliases: ["craftmix"],
			description: "List forge recipes and mix items together.",
			usage: "forge [mix <recipe>]",
		}, message, args);
	},
};
