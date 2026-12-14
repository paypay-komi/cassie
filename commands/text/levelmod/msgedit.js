const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "90a752b7-ceb6-402d-aae6-da3cfa0fbef6",
	name: "msgedit",
	parent: "levelmod",
	description: "Rewrite a message Cassie sent.",
	usage: "levelmod msgedit <message link> <new text>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("msgedit", message, args);
	},
};
