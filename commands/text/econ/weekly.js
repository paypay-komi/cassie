const { PermissionsBitField } = require("discord.js");
const { weekly } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "9a8da19c-6d74-4920-bcf3-0da823455271",
	name: "weekly",
	aliases: ["weeklyreward"],
	description: "Claim the weekly currency and fluff reward.",
	usage: "weekly",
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
		return finish(message, "weekly", args, (ctx) => weekly(ctx.world, ctx));
	},
};
