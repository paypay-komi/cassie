const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "304e5484-8d1c-4f0d-beea-2ada1e6065a9",
	name: "econlevel",
	aliases: ["ecolevel"],
	description: "Post hop level-ups in a channel.",
	usage: "econlevel [#channel|off]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "304e5484-8d1c-4f0d-beea-2ada1e6065a9",
			name: "econlevel",
			aliases: ["ecolevel"],
			description: "Post hop level-ups in a channel.",
			usage: "econlevel [#channel|off]",
		}, message, args);
	},
};
