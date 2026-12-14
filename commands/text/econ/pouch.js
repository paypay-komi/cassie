const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "89a7034d-dd79-4691-abe7-26557024c440",
	name: "pouch",
	aliases: ["carrotbag"],
	description: "Use, sell, or gift items in your global pouch.",
	usage: "pouch [use|sell|gift] [item] [amount]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "89a7034d-dd79-4691-abe7-26557024c440",
			name: "pouch",
			aliases: ["carrotbag"],
			description: "Use, sell, or gift items in your global pouch.",
			usage: "pouch [use|sell|gift] [item] [amount]",
		}, message, args);
	},
};
