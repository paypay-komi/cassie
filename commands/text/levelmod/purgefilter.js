const { PermissionsBitField } = require("discord.js");
const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "82ed7d9d-f8da-4b3b-b1e9-ab019c38bd1a",
	name: "purgefilter",
	parent: "levelmod",
	description: "Sweep messages by bots, links, text, and more.",
	usage: "levelmod purgefilter <kind> [text] [count]",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageMessages, PermissionsBitField.Flags.ReadMessageHistory],
	async execute(message, args) {
		const kind = kinds.purgefilter || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.purgefilter(message, args || [], ctx);
	},
};
