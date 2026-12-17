const { PermissionsBitField } = require("discord.js");
const { econotify } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "82c2cddf-709d-464a-921d-8f1d8f0add5f",
	name: "econotify",
	aliases: ["hopnotify"],
	description: "Turn your level and buff notices on or off.",
	usage: "econotify [on|off]",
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
		return finish(message, "econotify", args, (ctx) => econotify(ctx.world, ctx));
	},
};
