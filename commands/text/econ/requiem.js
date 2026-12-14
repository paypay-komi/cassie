const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "bf8c2e6b-edb7-4fe3-8915-b1efbad1b88b",
	name: "requiem",
	aliases: ["bunvault"],
	description: "Personal vault. Store items outside your pouch.",
	usage: "requiem [store|take] [item] [amount]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "bf8c2e6b-edb7-4fe3-8915-b1efbad1b88b",
			name: "requiem",
			aliases: ["bunvault"],
			description: "Personal vault. Store items outside your pouch.",
			usage: "requiem [store|take] [item] [amount]",
		}, message, args);
	},
};
