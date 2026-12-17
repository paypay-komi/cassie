const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "ee9be81a-3888-4a3d-8abb-b77f8be59177",
	name: "togglensfw",
	parent: "levelmod",
	description: "Age-restrict a channel, or open it back up.",
	usage: "levelmod togglensfw [#channel]",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageChannels],
	async execute(message, args) {
		const kind = kinds.togglensfw || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.togglensfw(message, args || [], ctx);
	},
};
