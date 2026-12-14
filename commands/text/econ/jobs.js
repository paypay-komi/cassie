const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "7f9b8968-5e82-4b42-94d8-13ebe2826ace",
	name: "jobs",
	aliases: ["profession"],
	description: "Professions, shift minigame, perks, and the featured job.",
	usage: "jobs [join|shift|perks|featured]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "7f9b8968-5e82-4b42-94d8-13ebe2826ace",
			name: "jobs",
			aliases: ["profession"],
			description: "Professions, shift minigame, perks, and the featured job.",
			usage: "jobs [join|shift|perks|featured]",
		}, message, args);
	},
};
