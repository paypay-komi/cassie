const { PermissionsBitField } = require("discord.js");
const { jobs } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "7f9b8968-5e82-4b42-94d8-13ebe2826ace",
	name: "jobs",
	aliases: ["profession"],
	description: "Professions, shift minigame, perks, and the featured job.",
	usage: "jobs [join|shift|perks|featured]",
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
		return finish(message, "jobs", args, (ctx) => jobs(ctx.world, ctx));
	},
};
