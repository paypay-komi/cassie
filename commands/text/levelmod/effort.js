const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "6fc93897-1e28-4012-94ce-ae5c9fd1d0bb",
	name: "effort",
	parent: "levelmod",
	description: "Longer messages and pictures earn extra XP.",
	usage: "levelmod effort <on|off> [chars] [image bonus]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.effort || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.effort(message, args || [], ctx);
	},
};
