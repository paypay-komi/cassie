const { PermissionsBitField } = require("discord.js");
const { privateroom } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "f675de16-9693-445b-b37d-83d9996009c9",
	name: "privateroom",
	aliases: ["burrowroom"],
	description: "Buy a private thread with server coins. It expires.",
	usage: "privateroom <hours> [name]",
	slash: false,
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},
	requiredBotPermissions: [
		PermissionsBitField.Flags.CreatePrivateThreads,
		PermissionsBitField.Flags.SendMessagesInThreads,
	],

	async execute(message, args) {
		return finish(message, "privateroom", args, (ctx) => privateroom(ctx.world, ctx));
	},
};
