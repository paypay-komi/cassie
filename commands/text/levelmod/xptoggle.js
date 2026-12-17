const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "bb57b90d-ffbc-40d7-b5ac-42296a36c597",
	name: "xptoggle",
	parent: "levelmod",
	description: "Toggle XP in threads, forums, voice-text, and slash commands.",
	usage: "levelmod xptoggle <threads|forums|voice|slash> <on|off>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.xptoggle || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.xptoggle(message, args || [], ctx);
	},
};
