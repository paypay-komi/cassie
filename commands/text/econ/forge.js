const { PermissionsBitField } = require("discord.js");
const { forge } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "16fcdc4d-a49c-4709-945c-bc61e18cfe6f",
	name: "forge",
	aliases: ["craftmix"],
	description: "List forge recipes and mix items together.",
	usage: "forge [mix <recipe>]",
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
		return finish(message, "forge", args, (ctx) => forge(ctx.world, ctx));
	},
};
