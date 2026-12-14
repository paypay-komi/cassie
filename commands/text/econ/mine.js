const { PermissionsBitField } = require("discord.js");
const { mine } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "5e986c72-6b5d-440e-854c-023a63c661a6",
	name: "mine",
	aliases: ["dig"],
	description: "Mine a zone with a pickaxe.",
	usage: "mine [zone]",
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
		return finish(message, "mine", args, (ctx) => mine(ctx.world, ctx));
	},
};
