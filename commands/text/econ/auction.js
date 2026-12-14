const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "4239fe28-6c33-48c9-bcd9-ff23f27b5367",
	name: "auction",
	aliases: ["bunauction"],
	description: "Auctions: list an item, bid, or search.",
	usage: "auction [list|bid|search]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "4239fe28-6c33-48c9-bcd9-ff23f27b5367",
			name: "auction",
			aliases: ["bunauction"],
			description: "Auctions: list an item, bid, or search.",
			usage: "auction [list|bid|search]",
		}, message, args);
	},
};
