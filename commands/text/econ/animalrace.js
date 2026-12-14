const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "821ea9fc-abae-4163-836c-cc1dcf44f71e",
	name: "animalrace",
	aliases: ["racebet"],
	description: "Bet carrots on a bunny race.",
	usage: "animalrace [animal] [amount]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "821ea9fc-abae-4163-836c-cc1dcf44f71e",
			name: "animalrace",
			aliases: ["racebet"],
			description: "Bet carrots on a bunny race.",
			usage: "animalrace [animal] [amount]",
		}, message, args);
	},
};
