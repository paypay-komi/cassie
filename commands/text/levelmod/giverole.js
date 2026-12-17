const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "40c4d8c1-a271-43d4-8323-39619eb6e6dc",
	name: "giverole",
	parent: "levelmod",
	description: "Give a role to a user.",
	usage: "levelmod giverole <@user> <@role>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		const kind = kinds.giverole || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.giverole(message, args || [], ctx);
	},
};
