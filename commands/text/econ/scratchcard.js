const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "fb812d5a-fd39-4b83-b401-123c62ed73f5",
	name: "scratchcard",
	aliases: ["petscratch"],
	description: "Scratch a card. A pet improves the odds.",
	usage: "scratchcard",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "fb812d5a-fd39-4b83-b401-123c62ed73f5",
			name: "scratchcard",
			aliases: ["petscratch"],
			description: "Scratch a card. A pet improves the odds.",
			usage: "scratchcard",
		}, message, args);
	},
};
