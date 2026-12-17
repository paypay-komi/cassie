const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "66906e5a-5dba-4c87-b592-e1a94215ed51",
	name: "punishlist",
	parent: "levelmod",
	description: "List active punishments.",
	usage: "levelmod punishlist",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.punishlist || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.punishlist(message, args || [], ctx);
	},
};
