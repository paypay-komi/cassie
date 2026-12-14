const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "40c4d8c1-a271-43d4-8323-39619eb6e6dc",
	name: "giverole",
	parent: "levelmod",
	description: "Give a role to a bunny.",
	usage: "levelmod giverole <@bunny> <@role>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("giverole", message, args);
	},
};
