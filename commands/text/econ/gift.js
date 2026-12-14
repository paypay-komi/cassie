const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "5a8368d8-fb2a-4801-8436-de8e716fa99e",
	name: "gift",
	aliases: ["carrotgift"],
	description: "Gift global carrots or a pouch item to another bun.",
	usage: "gift <amount|item> [amount] @user",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "5a8368d8-fb2a-4801-8436-de8e716fa99e",
			name: "gift",
			aliases: ["carrotgift"],
			description: "Gift global carrots or a pouch item to another bun.",
			usage: "gift <amount|item> [amount] @user",
		}, message, args);
	},
};
