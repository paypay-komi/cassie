const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "964a8b5f-b8c7-44fa-9ba2-190febdb6c26",
	name: "aicredits",
	aliases: ["hopcredits"],
	description: "See your local AI story credits.",
	usage: "aicredits",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "964a8b5f-b8c7-44fa-9ba2-190febdb6c26",
			name: "aicredits",
			aliases: ["hopcredits"],
			description: "See your local AI story credits.",
			usage: "aicredits",
		}, message, args);
	},
};
