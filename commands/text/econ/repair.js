const { PermissionsBitField } = require("discord.js");
const { repair } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "b38e76f6-376f-4f54-bb3e-d90ae7334982",
	name: "repair",
	aliases: ["mendtool"],
	description: "Repair a tool with currency or a repair kit.",
	usage: "repair [tool]",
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
		return finish(message, "repair", args, (ctx) => repair(ctx.world, ctx));
	},
};
