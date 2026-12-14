const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "c576a03a-f2b0-45f4-81d4-58afc313d225",
	name: "softmute",
	parent: "levelmod",
	description: "Mute a bunny, using the default length if you skip one.",
	usage: "levelmod softmute <@bunny> [length] [reason]",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ModerateMembers],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("softmute", message, args);
	},
};
