const { PermissionsBitField } = require("discord.js");
const { auction } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "4239fe28-6c33-48c9-bcd9-ff23f27b5367",
	name: "auction",
	aliases: ["bunauction"],
	description: "Auctions: list an item, bid, or search.",
	usage: "auction [list|bid|search]",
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
		return finish(message, "auction", args, (ctx) => auction(ctx.world, ctx));
	},
};
