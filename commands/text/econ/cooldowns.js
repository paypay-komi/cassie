const { PermissionsBitField } = require("discord.js");
const { cooldowns } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "bf107419-8c95-4234-9b1f-d1edf2b51c18",
	name: "cooldowns",
	aliases: ["hopcds"],
	description: "Show which actions are still on cooldown.",
	usage: "cooldowns",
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
		return finish(message, "cooldowns", args, (ctx) => cooldowns(ctx.world, ctx));
	},
};
