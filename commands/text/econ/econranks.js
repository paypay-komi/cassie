const { PermissionsBitField } = require("discord.js");
const { econranks } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "15998597-7c6d-4a14-b8c2-553597dc1398",
	name: "econranks",
	aliases: ["granks"],
	description: "Rankings for worth, the season, or a profession.",
	usage: "econranks [event|job]",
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
		return finish(message, "econranks", args, (ctx) => econranks(ctx.world, ctx));
	},
};
