const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "8f16592e-02a3-4770-bf26-8b7a87830615",
	name: "globalshop",
	aliases: ["toolshop"],
	description: "Buy tools, eggs, and upgrades with global carrots.",
	usage: "globalshop [buy <sku>]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "8f16592e-02a3-4770-bf26-8b7a87830615",
			name: "globalshop",
			aliases: ["toolshop"],
			description: "Buy tools, eggs, and upgrades with global carrots.",
			usage: "globalshop [buy <sku>]",
		}, message, args);
	},
};
