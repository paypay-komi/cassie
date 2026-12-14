const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "590c32c3-d5ca-4085-bdfd-4a1544162bbc",
	name: "nickset",
	parent: "levelmod",
	description: "Set or clear a nickname.",
	usage: "levelmod nickset <@user> <name|clear>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageNicknames],
	async execute(message, args) {
		const kind = kinds.nickset || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.nickset(message, args || [], ctx);
	},
};
