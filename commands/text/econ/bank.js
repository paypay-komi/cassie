const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "f4f0b562-6668-4cfd-9192-9a22867d1a40",
	name: "bank",
	aliases: ["burrowbank"],
	description: "Deposit or withdraw carrots. Bank capacity grows with hops (XP).",
	usage: "bank [deposit|withdraw|info] [amount|all]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "f4f0b562-6668-4cfd-9192-9a22867d1a40",
			name: "bank",
			aliases: ["burrowbank"],
			description: "Deposit or withdraw carrots. Bank capacity grows with hops (XP).",
			usage: "bank [deposit|withdraw|info] [amount|all]",
		}, message, args);
	},
};
