const { PermissionsBitField } = require("discord.js");
const { buffnotice } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "c0bbf36c-77fd-433a-9523-a3386e99d80e",
	name: "buffnotice",
	aliases: ["hopbuffnotice"],
	description: "Announce buffs and optionally give activators a role.",
	usage: "buffnotice [#channel] [@role]|off",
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
		return finish(message, "buffnotice", args, (ctx) => buffnotice(ctx.world, ctx));
	},
};
