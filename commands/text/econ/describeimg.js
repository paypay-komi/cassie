const { PermissionsBitField } = require("discord.js");
const { describeimg } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "91aff6ba-d5d2-478a-9ff5-8288b1bb17e8",
	name: "describeimg",
	aliases: ["imgdesc"],
	description: "Describe an attached image with the local model.",
	usage: "describeimg",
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
		return finish(message, "describeimg", args, (ctx) => describeimg(ctx.world, ctx), { images: true });
	},
};
