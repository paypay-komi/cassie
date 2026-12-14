const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "634260a7-0508-4ed5-a670-025de97403a0",
	name: "rrtype",
	parent: "levelmod",
	description: "Reaction-role behaviour: toggle, group-lock, persistent, or reverse.",
	usage: "levelmod rrtype <mode> <message link>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("rrtype", message, args);
	},
};
