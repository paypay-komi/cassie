const { PermissionsBitField } = require("discord.js");
const { explore } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c139cc5d-9796-4ad4-a06c-c6831e16c7f5",
	name: "explore",
	aliases: ["burrowexplore"],
	description: "Explore a field. Some paths can empty your pocket.",
	usage: "explore [zone]",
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
		return finish(message, "explore", args, (ctx) => explore(ctx.world, ctx));
	},
};
