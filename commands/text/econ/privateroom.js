const { PermissionsBitField } = require("discord.js");
const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "f675de16-9693-445b-b37d-83d9996009c9",
	name: "privateroom",
	aliases: ["burrowroom"],
	description: "Buy a private thread with server coins. It expires.",
	usage: "privateroom <hours> [name]",
	botPermissions: [
		PermissionsBitField.Flags.CreatePrivateThreads,
		PermissionsBitField.Flags.SendMessagesInThreads,
	],
});
