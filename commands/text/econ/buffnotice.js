const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c0bbf36c-77fd-433a-9523-a3386e99d80e",
	name: "buffnotice",
	aliases: ["hopbuffnotice"],
	description: "Announce buffs and optionally give activators a role.",
	usage: "buffnotice [#channel] [@role]|off",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "c0bbf36c-77fd-433a-9523-a3386e99d80e",
			name: "buffnotice",
			aliases: ["hopbuffnotice"],
			description: "Announce buffs and optionally give activators a role.",
			usage: "buffnotice [#channel] [@role]|off",
		}, message, args);
	},
};
