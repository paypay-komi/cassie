const { PermissionsBitField } = require("discord.js");
const { bank } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "f4f0b562-6668-4cfd-9192-9a22867d1a40",
	name: "bank",
	aliases: ["burrowbank"],
	description: "Deposit or withdraw currency. Bank capacity grows with hops (XP).",
	usage: "bank [deposit|withdraw|info] [amount|all]",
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
		return finish(message, "bank", args, (ctx) => bank(ctx.world, ctx));
	},
};
