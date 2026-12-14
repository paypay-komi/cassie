const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "7b7f12c0-3cb4-48fe-96c5-14fcc17c246c",
	name: "iteminfo",
	aliases: ["carrotitem"],
	description: "Look up an item in the global carrot catalogue.",
	usage: "iteminfo [name]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "7b7f12c0-3cb4-48fe-96c5-14fcc17c246c",
			name: "iteminfo",
			aliases: ["carrotitem"],
			description: "Look up an item in the global carrot catalogue.",
			usage: "iteminfo [name]",
		}, message, args);
	},
};
