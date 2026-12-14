const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "cfe2b7d5-fafd-457e-8f43-834334605609",
	name: "msgbuild",
	parent: "levelmod",
	description: "Build, save, send, and resend an embed or components-v2 message.",
	usage: "levelmod msgbuild <save|send|resend|list> ...",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("msgbuild", message, args);
	},
};
