const { PermissionsBitField } = require("discord.js");
const { shopadmin } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "751ef53a-a625-42ad-9a2f-e665f5aa5dbb",
	name: "shopadmin",
	aliases: ["shoptools"],
	description: "Server shop prefix, coin tools, member view, bans, and logs.",
	usage: "shopadmin [prefix|give|take|ban|unban|member|log]",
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
		return finish(message, "shopadmin", args, (ctx) => shopadmin(ctx.world, ctx));
	},
};
