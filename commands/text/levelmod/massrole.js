const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "c75cefdc-001a-4b5e-a0a8-39c6f4a11940",
	name: "massrole",
	parent: "levelmod",
	description: "Add or remove a role for the whole server, after a confirm button.",
	usage: "levelmod massrole <add|remove> <@role>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		const kind = kinds.massrole || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.massrole(message, args || [], ctx);
	},
};
