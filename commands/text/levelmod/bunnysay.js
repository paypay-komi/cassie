const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "44b2317b-57bd-4dee-821e-7e7dcf012eb6",
	name: "bunnysay",
	parent: "levelmod",
	description: "Say something, optionally as an embed with vote reactions.",
	usage: "levelmod bunnysay [--embed] [--vote] <text>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("bunnysay", message, args);
	},
};
