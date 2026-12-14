const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "94f94c06-2b15-490a-b40e-e939918e0fe9",
	name: "takerole",
	parent: "levelmod",
	description: "Take a role from a user.",
	usage: "levelmod takerole <@user> <@role>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		const kind = kinds.takerole || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.takerole(message, args || [], ctx);
	},
};
