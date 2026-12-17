const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "c576a03a-f2b0-45f4-81d4-58afc313d225",
	name: "softmute",
	parent: "levelmod",
	description: "Mute a user, using the default length if you skip one.",
	usage: "levelmod softmute <@user> [length] [reason]",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ModerateMembers],
	async execute(message, args) {
		const kind = kinds.softmute || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.softmute(message, args || [], ctx);
	},
};
