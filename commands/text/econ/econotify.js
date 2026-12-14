const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "82c2cddf-709d-464a-921d-8f1d8f0add5f",
	name: "econotify",
	aliases: ["hopnotify"],
	description: "Turn your burrow level and buff notices on or off.",
	usage: "econotify [on|off]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "82c2cddf-709d-464a-921d-8f1d8f0add5f",
			name: "econotify",
			aliases: ["hopnotify"],
			description: "Turn your burrow level and buff notices on or off.",
			usage: "econotify [on|off]",
		}, message, args);
	},
};
