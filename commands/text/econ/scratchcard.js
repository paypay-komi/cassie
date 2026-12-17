const { PermissionsBitField } = require("discord.js");
const { scratchcard } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "fb812d5a-fd39-4b83-b401-123c62ed73f5",
	name: "scratchcard",
	aliases: ["petscratch"],
	description: "Scratch a card. A pet improves the odds.",
	usage: "scratchcard",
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
		return finish(message, "scratchcard", args, (ctx) => scratchcard(ctx.world, ctx));
	},
};
