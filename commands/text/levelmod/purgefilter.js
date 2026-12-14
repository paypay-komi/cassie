const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "82ed7d9d-f8da-4b3b-b1e9-ab019c38bd1a",
	name: "purgefilter",
	parent: "levelmod",
	description: "Sweep messages by bots, links, text, and more.",
	usage: "levelmod purgefilter <kind> [text] [count]",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageMessages, PermissionsBitField.Flags.ReadMessageHistory],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("purgefilter", message, args);
	},
};
