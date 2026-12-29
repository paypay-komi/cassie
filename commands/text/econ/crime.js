const { PermissionsBitField } = require("discord.js");
const { crime } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "dc12a5ec-20d3-4010-bb43-5e44454cda11",
	name: "crime",
	aliases: ["burrowcrime"],
	description: "Risk a heist for currency. Failure and danger hit your balance.",
	usage: "crime",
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
		return finish(message, "crime", args, (ctx) => crime(ctx.world, ctx));
	},
};
