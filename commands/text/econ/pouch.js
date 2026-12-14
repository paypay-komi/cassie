const { PermissionsBitField } = require("discord.js");
const { pouch } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "89a7034d-dd79-4691-abe7-26557024c440",
	name: "pouch",
	aliases: ["carrotbag"],
	description: "Use, sell, or gift items in your global pouch.",
	usage: "pouch [use|sell|gift] [item] [amount]",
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
		return finish(message, "pouch", args, (ctx) => pouch(ctx.world, ctx));
	},
};
