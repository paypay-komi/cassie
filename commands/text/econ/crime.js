const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "dc12a5ec-20d3-4010-bb43-5e44454cda11",
	name: "crime",
	aliases: ["burrowcrime"],
	description: "Risk a heist for carrots. Failure and danger hit your pocket.",
	usage: "crime",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "dc12a5ec-20d3-4010-bb43-5e44454cda11",
			name: "crime",
			aliases: ["burrowcrime"],
			description: "Risk a heist for carrots. Failure and danger hit your pocket.",
			usage: "crime",
		}, message, args);
	},
};
