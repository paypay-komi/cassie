const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "52f47be5-565f-4582-a333-3afed90fa709",
	name: "lvltags",
	parent: "levelmod",
	description: "Level-up tags: previous, next, needed, and earned role text.",
	usage: "levelmod lvltags <template|reset>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.lvltags || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.lvltags(message, args || [], ctx);
	},
};
