const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "9b7dbbd7-8a9d-4c48-ba63-a17892404850",
	name: "serverstash",
	aliases: ["stash"],
	description: "Community item storage, role access, and a log.",
	usage: "serverstash [deposit|take|role|log]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "9b7dbbd7-8a9d-4c48-ba63-a17892404850",
			name: "serverstash",
			aliases: ["stash"],
			description: "Community item storage, role access, and a log.",
			usage: "serverstash [deposit|take|role|log]",
		}, message, args);
	},
};
