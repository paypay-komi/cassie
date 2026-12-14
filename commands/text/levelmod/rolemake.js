const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "db136308-0f99-4695-a932-6d3d8936a283",
	name: "rolemake",
	parent: "levelmod",
	description: "Create a role, or update one that already has that name.",
	usage: "levelmod rolemake <name> [hex] [hoist] [mention]",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("rolemake", message, args);
	},
};
