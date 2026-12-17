const { PermissionsBitField } = require("discord.js");
const { mentionbot } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "bd5fee38-09aa-401f-bbda-681d03f3e05e",
	name: "mentionbot",
	aliases: ["chatbot"],
	description: "Reply when Cassie is mentioned.",
	usage: "mentionbot [on|off|persona <words>]",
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
		return finish(message, "mentionbot", args, (ctx) => mentionbot(ctx.world, ctx));
	},
};
