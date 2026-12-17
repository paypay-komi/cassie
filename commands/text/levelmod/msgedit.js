const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "90a752b7-ceb6-402d-aae6-da3cfa0fbef6",
	name: "msgedit",
	parent: "levelmod",
	description: "Rewrite a message Cassie sent.",
	usage: "levelmod msgedit <message link> <new text>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages],
	async execute(message, args) {
		const kind = kinds.msgedit || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.msgedit(message, args || [], ctx);
	},
};
