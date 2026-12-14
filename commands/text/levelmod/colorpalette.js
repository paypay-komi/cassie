const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "9233ae6f-93d6-48e5-85e9-9a76a5de2c0a",
	name: "colorpalette",
	parent: "levelmod",
	description: "Create a colour-role palette: normal 20, pastel 8, or dark 8.",
	usage: "levelmod colorpalette <normal|pastel|dark>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		const kind = kinds.colorpalette || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.colorpalette(message, args || [], ctx);
	},
};
