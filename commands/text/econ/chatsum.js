const { PermissionsBitField } = require("discord.js");
const { chatsum } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "da38edf6-07c1-467c-8238-156def21c08e",
	name: "chatsum",
	aliases: ["channelsum"],
	description: "Summarise this channel's recent chat.",
	usage: "chatsum [count]",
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
		return finish(message, "chatsum", args, (ctx) => chatsum(ctx.world, ctx), { history: true });
	},
};
