const { PermissionsBitField } = require("discord.js");
const { econseason } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "70f98705-9907-4e4d-85e9-7f1162355f82",
	name: "econseason",
	aliases: ["gseason"],
	description: "This season's zone and its hop.",
	usage: "econseason [enter]",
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
		return finish(message, "econseason", args, (ctx) => econseason(ctx.world, ctx));
	},
};
