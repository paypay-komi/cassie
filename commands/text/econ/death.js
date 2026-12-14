const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "53911f1e-04b5-4706-a817-1d4693d094eb",
	name: "death",
	aliases: ["peril"],
	description: "See risky zones and pocket carrots lost there. The bank stays safe.",
	usage: "death",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "53911f1e-04b5-4706-a817-1d4693d094eb",
			name: "death",
			aliases: ["peril"],
			description: "See risky zones and pocket carrots lost there. The bank stays safe.",
			usage: "death",
		}, message, args);
	},
};
