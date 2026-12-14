const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "3f80092d-8480-45a1-98f3-96eb2afdc461",
	name: "bannerpull",
	aliases: ["fluffbanner"],
	description: "Pull the meadow banner with fluff.",
	usage: "bannerpull [meadow] [count]",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "3f80092d-8480-45a1-98f3-96eb2afdc461",
			name: "bannerpull",
			aliases: ["fluffbanner"],
			description: "Pull the meadow banner with fluff.",
			usage: "bannerpull [meadow] [count]",
		}, message, args);
	},
};
