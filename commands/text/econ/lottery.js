const { PermissionsBitField } = require("discord.js");
const { lottery } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "15e8ac36-0ed6-4ae1-9887-28a87b715e3d",
	name: "lottery",
	aliases: ["nekoteria"],
	description: "Hourly lottery for this server's currency.",
	usage: "lottery [buy [count]]",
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
		return finish(message, "lottery", args, (ctx) => lottery(ctx.world, ctx));
	},
};
