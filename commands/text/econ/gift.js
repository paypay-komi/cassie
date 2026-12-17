const { PermissionsBitField } = require("discord.js");
const { gift } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "5a8368d8-fb2a-4801-8436-de8e716fa99e",
	name: "gift",
	aliases: ["carrotgift"],
	description: "Gift global carrots or a pouch item to another user.",
	usage: "gift <amount|item> [amount] @user",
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
		return finish(message, "gift", args, (ctx) => gift(ctx.world, ctx));
	},
};
