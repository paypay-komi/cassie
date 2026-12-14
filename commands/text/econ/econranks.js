const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "15998597-7c6d-4a14-b8c2-553597dc1398",
	name: "econranks",
	aliases: ["granks"],
	description: "Rankings for worth, the season, or a profession.",
	usage: "econranks [event|job]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "15998597-7c6d-4a14-b8c2-553597dc1398",
			name: "econranks",
			aliases: ["granks"],
			description: "Rankings for worth, the season, or a profession.",
			usage: "econranks [event|job]",
		}, message, args);
	},
};
