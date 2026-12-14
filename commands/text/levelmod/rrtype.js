const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "634260a7-0508-4ed5-a670-025de97403a0",
	name: "rrtype",
	parent: "levelmod",
	description: "Reaction-role behaviour: toggle, group-lock, persistent, or reverse.",
	usage: "levelmod rrtype <mode> <message link>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		const kind = kinds.rrtype || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.rrtype(message, args || [], ctx);
	},
};
