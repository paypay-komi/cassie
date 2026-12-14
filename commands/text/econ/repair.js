const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "b38e76f6-376f-4f54-bb3e-d90ae7334982",
	name: "repair",
	aliases: ["mendtool"],
	description: "Repair a tool with carrots or a repair kit.",
	usage: "repair [tool]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "b38e76f6-376f-4f54-bb3e-d90ae7334982",
			name: "repair",
			aliases: ["mendtool"],
			description: "Repair a tool with carrots or a repair kit.",
			usage: "repair [tool]",
		}, message, args);
	},
};
