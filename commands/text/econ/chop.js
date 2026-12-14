const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c49287fe-8f46-4dde-a1c8-7d7a6febb911",
	name: "chop",
	aliases: ["woodchop"],
	description: "Chop a grove with an axe.",
	usage: "chop [zone]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "c49287fe-8f46-4dde-a1c8-7d7a6febb911",
			name: "chop",
			aliases: ["woodchop"],
			description: "Chop a grove with an axe.",
			usage: "chop [zone]",
		}, message, args);
	},
};
