const { PermissionsBitField } = require("discord.js");
const { death } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "53911f1e-04b5-4706-a817-1d4693d094eb",
	name: "death",
	aliases: ["peril"],
	description: "See risky zones and pocket carrots lost there. The bank stays safe.",
	usage: "death",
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
		return finish(message, "death", args, (ctx) => death(ctx.world, ctx));
	},
};
