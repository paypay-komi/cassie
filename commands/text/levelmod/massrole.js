const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "c75cefdc-001a-4b5e-a0a8-39c6f4a11940",
	name: "massrole",
	parent: "levelmod",
	description: "Add or remove a role for the whole burrow, after a confirm button.",
	usage: "levelmod massrole <add|remove> <@role>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("massrole", message, args);
	},
};
