const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "62cebf9c-8c27-4d92-b4fd-f350a8056d1d",
	name: "aipersona",
	aliases: ["aicharacter"],
	description: "Channel bunnies that chat and welcome new members.",
	usage: "aipersona [add|list|remove]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "62cebf9c-8c27-4d92-b4fd-f350a8056d1d",
			name: "aipersona",
			aliases: ["aicharacter"],
			description: "Channel bunnies that chat and welcome new members.",
			usage: "aipersona [add|list|remove]",
		}, message, args);
	},
};
