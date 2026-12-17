const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "6d1d2e16-1d39-46cf-bd54-5d24897cad8c",
	name: "wordxp",
	parent: "levelmod",
	description: "Earn XP per word instead of a flat nibble.",
	usage: "levelmod wordxp <on|off> [per word]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.wordxp || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.wordxp(message, args || [], ctx);
	},
};
