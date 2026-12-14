const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "76e54acc-d9c6-4cd6-a440-fd7d3d344dce",
	name: "claimcode",
	aliases: ["promocode"],
	description: "Redeem a promo code. Managers can create one.",
	usage: "claimcode <code> | create <code> <carrots> [uses]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "76e54acc-d9c6-4cd6-a440-fd7d3d344dce",
			name: "claimcode",
			aliases: ["promocode"],
			description: "Redeem a promo code. Managers can create one.",
			usage: "claimcode <code> | create <code> <carrots> [uses]",
		}, message, args);
	},
};
