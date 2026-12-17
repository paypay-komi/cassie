const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "d0f70d5d-c190-4855-b648-2880321f25de",
	name: "highlight",
	parent: "levelmod",
	description: "Auto-post weekly or monthly top-10 XP highlights.",
	usage: "levelmod highlight <weekly|monthly|channel> ...",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.highlight || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.highlight(message, args || [], ctx);
	},
};
