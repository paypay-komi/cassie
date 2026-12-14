const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "da38edf6-07c1-467c-8238-156def21c08e",
	name: "chatsum",
	aliases: ["channelsum"],
	description: "Summarise this channel's recent chat.",
	usage: "chatsum [count]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "da38edf6-07c1-467c-8238-156def21c08e",
			name: "chatsum",
			aliases: ["channelsum"],
			description: "Summarise this channel's recent chat.",
			usage: "chatsum [count]",
			history: true,
		}, message, args);
	},
};
