const { PermissionsBitField } = require("discord.js");
const { adventure } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c2627892-146a-4fa0-a462-7330883338d7",
	name: "adventure",
	aliases: ["burrowadv"],
	description: "Adventure a cavern or the Babel stair.",
	usage: "adventure [zone]",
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
		return finish(message, "adventure", args, (ctx) => adventure(ctx.world, ctx));
	},
};
