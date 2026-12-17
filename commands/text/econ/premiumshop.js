const { PermissionsBitField } = require("discord.js");
const { premiumshop } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "272f7088-2b10-4841-9b6d-12a87a665db9",
	name: "premiumshop",
	aliases: ["nekoshop"],
	description: "Spend fluff, the premium currency.",
	usage: "premiumshop [buy <sku>]",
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
		return finish(message, "premiumshop", args, (ctx) => premiumshop(ctx.world, ctx));
	},
};
