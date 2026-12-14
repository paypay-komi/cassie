const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "91aff6ba-d5d2-478a-9ff5-8288b1bb17e8",
	name: "describeimg",
	aliases: ["imgdesc"],
	description: "Describe an attached image with the local model.",
	usage: "describeimg",
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		return executeEcon({
			commandId: "91aff6ba-d5d2-478a-9ff5-8288b1bb17e8",
			name: "describeimg",
			aliases: ["imgdesc"],
			description: "Describe an attached image with the local model.",
			usage: "describeimg",
			images: true,
		}, message, args);
	},
};
