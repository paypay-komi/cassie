const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "751ef53a-a625-42ad-9a2f-e665f5aa5dbb",
	name: "shopadmin",
	aliases: ["shoptools"],
	description: "Server shop prefix, coin tools, member view, bans, and logs.",
	usage: "shopadmin [prefix|give|take|ban|unban|member|log]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "751ef53a-a625-42ad-9a2f-e665f5aa5dbb",
			name: "shopadmin",
			aliases: ["shoptools"],
			description: "Server shop prefix, coin tools, member view, bans, and logs.",
			usage: "shopadmin [prefix|give|take|ban|unban|member|log]",
		}, message, args);
	},
};
