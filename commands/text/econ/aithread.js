const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c2413a3d-b111-42e1-b914-21f9800f3453",
	name: "aithread",
	aliases: ["chatthread"],
	description: "Open an AI chat thread or a DM session.",
	usage: "aithread [open|say|dm|end]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "c2413a3d-b111-42e1-b914-21f9800f3453",
			name: "aithread",
			aliases: ["chatthread"],
			description: "Open an AI chat thread or a DM session.",
			usage: "aithread [open|say|dm|end]",
		}, message, args);
	},
};
