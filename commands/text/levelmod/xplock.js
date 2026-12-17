const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "96fdb889-d431-4bbe-ba77-c38d4b993240",
	name: "xplock",
	parent: "levelmod",
	description: "Only the server owner can change or reset XP.",
	usage: "levelmod xplock <on|off>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.xplock || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.xplock(message, args || [], ctx);
	},
};
