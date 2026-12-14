const { PermissionsBitField } = require("discord.js");
const { buffs } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "b94b67db-5d7e-45f0-af1d-65fc8b774b34",
	name: "buffs",
	aliases: ["hopbuffs"],
	description: "Show your active buffs.",
	usage: "buffs",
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
		return finish(message, "buffs", args, (ctx) => buffs(ctx.world, ctx));
	},
};
