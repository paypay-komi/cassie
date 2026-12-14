const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "70f98705-9907-4e4d-85e9-7f1162355f82",
	name: "econseason",
	aliases: ["gseason"],
	description: "This season's zone and its hop.",
	usage: "econseason [enter]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "70f98705-9907-4e4d-85e9-7f1162355f82",
			name: "econseason",
			aliases: ["gseason"],
			description: "This season's zone and its hop.",
			usage: "econseason [enter]",
		}, message, args);
	},
};
