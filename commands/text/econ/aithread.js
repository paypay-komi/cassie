const { PermissionsBitField } = require("discord.js");
const { aithread } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c2413a3d-b111-42e1-b914-21f9800f3453",
	name: "aithread",
	aliases: ["chatthread"],
	description: "Open an AI chat thread or a DM session.",
	usage: "aithread [open|say|dm|end]",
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
		return finish(message, "aithread", args, (ctx) => aithread(ctx.world, ctx));
	},
};
