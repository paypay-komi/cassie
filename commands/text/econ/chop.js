const { PermissionsBitField } = require("discord.js");
const { chop } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c49287fe-8f46-4dde-a1c8-7d7a6febb911",
	name: "chop",
	aliases: ["woodchop"],
	description: "Chop a grove with an axe.",
	usage: "chop [zone]",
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
		return finish(message, "chop", args, (ctx) => chop(ctx.world, ctx));
	},
};
