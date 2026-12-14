const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "5e986c72-6b5d-440e-854c-023a63c661a6",
	name: "mine",
	aliases: ["dig"],
	description: "Mine a burrow zone with a pickaxe.",
	usage: "mine [zone]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "5e986c72-6b5d-440e-854c-023a63c661a6",
			name: "mine",
			aliases: ["dig"],
			description: "Mine a burrow zone with a pickaxe.",
			usage: "mine [zone]",
		}, message, args);
	},
};
