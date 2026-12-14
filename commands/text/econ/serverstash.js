const { PermissionsBitField } = require("discord.js");
const { serverstash } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "9b7dbbd7-8a9d-4c48-ba63-a17892404850",
	name: "serverstash",
	aliases: ["stash"],
	description: "Community item storage, role access, and a log.",
	usage: "serverstash [deposit|take|role|log]",
	slash: false,
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return finish(message, "serverstash", args, (ctx) => serverstash(ctx.world, ctx));
	},
};
