const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "9a8da19c-6d74-4920-bcf3-0da823455271",
	name: "weekly",
	aliases: ["weeklyreward"],
	description: "Claim the weekly carrot and fluff reward.",
	usage: "weekly",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "9a8da19c-6d74-4920-bcf3-0da823455271",
			name: "weekly",
			aliases: ["weeklyreward"],
			description: "Claim the weekly carrot and fluff reward.",
			usage: "weekly",
		}, message, args);
	},
};
