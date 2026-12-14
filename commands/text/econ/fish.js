const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "32a14524-a07d-4e3f-ba1a-981d1696516a",
	name: "fish",
	aliases: ["burrowfish"],
	description: "Fish a pond with a rod.",
	usage: "fish [zone]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "32a14524-a07d-4e3f-ba1a-981d1696516a",
			name: "fish",
			aliases: ["burrowfish"],
			description: "Fish a pond with a rod.",
			usage: "fish [zone]",
		}, message, args);
	},
};
