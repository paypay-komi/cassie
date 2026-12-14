const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "44b2317b-57bd-4dee-821e-7e7dcf012eb6",
	name: "saymsg",
	parent: "levelmod",
	description: "Say something, optionally as an embed with vote reactions.",
	usage: "levelmod saymsg [--embed] [--vote] <text>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks],
	async execute(message, args) {
		const kind = kinds.saymsg || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.saymsg(message, args || [], ctx);
	},
};
