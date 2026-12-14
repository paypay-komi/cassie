const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "f675de16-9693-445b-b37d-83d9996009c9",
	name: "privateroom",
	aliases: ["burrowroom"],
	description: "Buy a private thread with server coins. It expires.",
	usage: "privateroom <hours> [name]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.CreatePrivateThreads,
		PermissionsBitField.Flags.SendMessagesInThreads,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "f675de16-9693-445b-b37d-83d9996009c9",
			name: "privateroom",
			aliases: ["burrowroom"],
			description: "Buy a private thread with server coins. It expires.",
			usage: "privateroom <hours> [name]",
			botPermissions: [
		PermissionsBitField.Flags.CreatePrivateThreads,
		PermissionsBitField.Flags.SendMessagesInThreads,
	],
		}, message, args);
	},
};
