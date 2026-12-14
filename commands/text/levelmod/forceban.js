const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "08401d70-e756-4764-9dce-b1f775498caf",
	name: "forceban",
	parent: "levelmod",
	description: "Ban a user id who is not in the server.",
	usage: "levelmod forceban <id> [length] [reason]",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.BanMembers],
	async execute(message, args) {
		const kind = kinds.forceban || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.forceban(message, args || [], ctx);
	},
};
