const { PermissionsBitField } = require("discord.js");
const { aipersona } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "62cebf9c-8c27-4d92-b4fd-f350a8056d1d",
	name: "aipersona",
	aliases: ["aicharacter"],
	description: "Channel personas that chat and welcome new members.",
	usage: "aipersona [add|list|remove]",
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
		return finish(message, "aipersona", args, (ctx) => aipersona(ctx.world, ctx));
	},
};
