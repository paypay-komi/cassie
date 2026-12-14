const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "59e0e65d-62ee-4363-a163-ef96f088a84e",
	name: "globaleco",
	aliases: ["globalwallet"],
	description: "Your cross-server carrot wallet, bank, and fluff.",
	usage: "globaleco",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "59e0e65d-62ee-4363-a163-ef96f088a84e",
			name: "globaleco",
			aliases: ["globalwallet"],
			description: "Your cross-server carrot wallet, bank, and fluff.",
			usage: "globaleco",
		}, message, args);
	},
};
