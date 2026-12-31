const { PermissionsBitField } = require("discord.js");
const { globalshop } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "8f16592e-02a3-4770-bf26-8b7a87830615",
	name: "globalshop",
	aliases: ["toolshop"],
	description: "Buy tools, eggs, and upgrades with this server's currency.",
	usage: "globalshop [buy <sku>]",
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
		return finish(message, "globalshop", args, (ctx) => globalshop(ctx.world, ctx));
	},
};
