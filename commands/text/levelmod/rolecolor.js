const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "58383ac5-f8d0-4d94-918c-8d94fba4c93e",
	name: "rolecolor",
	parent: "levelmod",
	description: "Dye a role.",
	usage: "levelmod rolecolor <@role> <#hex>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		const kind = kinds.rolecolor || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.rolecolor(message, args || [], ctx);
	},
};
