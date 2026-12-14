const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "272f7088-2b10-4841-9b6d-12a87a665db9",
	name: "premiumshop",
	aliases: ["nekoshop"],
	description: "Spend fluff, the premium burrow currency.",
	usage: "premiumshop [buy <sku>]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "272f7088-2b10-4841-9b6d-12a87a665db9",
			name: "premiumshop",
			aliases: ["nekoshop"],
			description: "Spend fluff, the premium burrow currency.",
			usage: "premiumshop [buy <sku>]",
		}, message, args);
	},
};
