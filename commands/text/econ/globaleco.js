const { PermissionsBitField } = require("discord.js");
const { globaleco } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "59e0e65d-62ee-4363-a163-ef96f088a84e",
	name: "globaleco",
	aliases: ["globalwallet"],
	description: "Your cross-server carrot wallet, bank, and fluff.",
	usage: "globaleco",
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
		return finish(message, "globaleco", args, (ctx) => globaleco(ctx.world, ctx));
	},
};
