const { PermissionsBitField } = require("discord.js");
const { animalrace } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "821ea9fc-abae-4163-836c-cc1dcf44f71e",
	name: "animalrace",
	aliases: ["racebet"],
	description: "Bet currency on an animal race.",
	usage: "animalrace [animal] [amount]",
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
		return finish(message, "animalrace", args, (ctx) => animalrace(ctx.world, ctx));
	},
};
