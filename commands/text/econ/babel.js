const { PermissionsBitField } = require("discord.js");
const { babel } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "298b3d30-51f1-4dd2-9f5d-7a589b5c8fda",
	name: "babel",
	aliases: ["towerbabel"],
	description: "Tower of Babel floor and where unlocks are posted.",
	usage: "babel [channel #channel|off]",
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
		return finish(message, "babel", args, (ctx) => babel(ctx.world, ctx));
	},
};
