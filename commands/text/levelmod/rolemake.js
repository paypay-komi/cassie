const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "db136308-0f99-4695-a932-6d3d8936a283",
	name: "rolemake",
	parent: "levelmod",
	description: "Create a role, or update one that already has that name.",
	usage: "levelmod rolemake <name> [hex] [hoist] [mention]",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		const kind = kinds.rolemake || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.rolemake(message, args || [], ctx);
	},
};
