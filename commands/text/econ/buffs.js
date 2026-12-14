const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "b94b67db-5d7e-45f0-af1d-65fc8b774b34",
	name: "buffs",
	aliases: ["hopbuffs"],
	description: "Show the buffs currently on your ears.",
	usage: "buffs",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "b94b67db-5d7e-45f0-af1d-65fc8b774b34",
			name: "buffs",
			aliases: ["hopbuffs"],
			description: "Show the buffs currently on your ears.",
			usage: "buffs",
		}, message, args);
	},
};
