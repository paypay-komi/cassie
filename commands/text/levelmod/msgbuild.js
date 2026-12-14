const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "cfe2b7d5-fafd-457e-8f43-834334605609",
	name: "msgbuild",
	parent: "levelmod",
	description: "Build, save, send, and resend an embed or components-v2 message.",
	usage: "levelmod msgbuild <save|send|resend|list> ...",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks],
	async execute(message, args) {
		const kind = kinds.msgbuild || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.msgbuild(message, args || [], ctx);
	},
};
