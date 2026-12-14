const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "94f94c06-2b15-490a-b40e-e939918e0fe9",
	name: "takerole",
	parent: "levelmod",
	description: "Take a role from a bunny.",
	usage: "levelmod takerole <@bunny> <@role>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("takerole", message, args);
	},
};
