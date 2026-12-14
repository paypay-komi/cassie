const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "cfd398d2-5b06-4088-a68b-268995c077d1",
	name: "aistyle",
	aliases: ["replystyle"],
	description: "Pick an AI personality and reply style for local AI.",
	usage: "aistyle [personality] [style]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "cfd398d2-5b06-4088-a68b-268995c077d1",
			name: "aistyle",
			aliases: ["replystyle"],
			description: "Pick an AI personality and reply style for local AI.",
			usage: "aistyle [personality] [style]",
		}, message, args);
	},
};
