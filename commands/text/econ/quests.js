const { PermissionsBitField } = require("discord.js");
const { quests } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "28d57522-79fe-426f-9f13-956823a91f85",
	name: "quests",
	aliases: ["hopquests"],
	description: "Daily and weekly quests.",
	usage: "quests [claim <id>]",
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
		return finish(message, "quests", args, (ctx) => quests(ctx.world, ctx));
	},
};
