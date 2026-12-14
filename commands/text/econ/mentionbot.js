const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "bd5fee38-09aa-401f-bbda-681d03f3e05e",
	name: "mentionbot",
	aliases: ["chatbot"],
	description: "Server bunny that answers when Cassie is mentioned.",
	usage: "mentionbot [on|off|persona <words>]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "bd5fee38-09aa-401f-bbda-681d03f3e05e",
			name: "mentionbot",
			aliases: ["chatbot"],
			description: "Server bunny that answers when Cassie is mentioned.",
			usage: "mentionbot [on|off|persona <words>]",
		}, message, args);
	},
};
