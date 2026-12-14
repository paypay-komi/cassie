const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "bf107419-8c95-4234-9b1f-d1edf2b51c18",
	name: "cooldowns",
	aliases: ["hopcds"],
	description: "Show which hops are still resting.",
	usage: "cooldowns",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "bf107419-8c95-4234-9b1f-d1edf2b51c18",
			name: "cooldowns",
			aliases: ["hopcds"],
			description: "Show which hops are still resting.",
			usage: "cooldowns",
		}, message, args);
	},
};
