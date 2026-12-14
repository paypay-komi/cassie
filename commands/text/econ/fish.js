const { PermissionsBitField } = require("discord.js");
const { fish } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "32a14524-a07d-4e3f-ba1a-981d1696516a",
	name: "fish",
	aliases: ["burrowfish"],
	description: "Fish a pond with a rod.",
	usage: "fish [zone]",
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
		return finish(message, "fish", args, (ctx) => fish(ctx.world, ctx));
	},
};
