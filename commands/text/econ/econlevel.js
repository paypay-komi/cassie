const { PermissionsBitField } = require("discord.js");
const { econlevel } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "304e5484-8d1c-4f0d-beea-2ada1e6065a9",
	name: "econlevel",
	aliases: ["ecolevel"],
	description: "Post hop level-ups in a channel.",
	usage: "econlevel [#channel|off]",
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
		return finish(message, "econlevel", args, (ctx) => econlevel(ctx.world, ctx));
	},
};
