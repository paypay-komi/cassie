const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "9233ae6f-93d6-48e5-85e9-9a76a5de2c0a",
	name: "colorpalette",
	parent: "levelmod",
	description: "Create a colour-role palette: normal 20, pastel 8, or dark 8.",
	usage: "levelmod colorpalette <normal|pastel|dark>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("colorpalette", message, args);
	},
};
