const { PermissionsBitField } = require("discord.js");
const { aistyle } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "cfd398d2-5b06-4088-a68b-268995c077d1",
	name: "aistyle",
	aliases: ["replystyle"],
	description: "Pick an AI personality and reply style for local AI.",
	usage: "aistyle [personality] [style]",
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
		return finish(message, "aistyle", args, (ctx) => aistyle(ctx.world, ctx));
	},
};
