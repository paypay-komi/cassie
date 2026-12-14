const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "28d57522-79fe-426f-9f13-956823a91f85",
	name: "quests",
	aliases: ["hopquests"],
	description: "Daily and weekly burrow quests.",
	usage: "quests [claim <id>]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "28d57522-79fe-426f-9f13-956823a91f85",
			name: "quests",
			aliases: ["hopquests"],
			description: "Daily and weekly burrow quests.",
			usage: "quests [claim <id>]",
		}, message, args);
	},
};
