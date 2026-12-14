const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "58383ac5-f8d0-4d94-918c-8d94fba4c93e",
	name: "rolecolor",
	parent: "levelmod",
	description: "Dye a role.",
	usage: "levelmod rolecolor <@role> <#hex>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("rolecolor", message, args);
	},
};
