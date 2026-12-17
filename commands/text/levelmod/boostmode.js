const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "5ba11729-3d71-4023-8ab4-981a9b03a863",
	name: "boostmode",
	parent: "levelmod",
	description: "Stack XP boosters, or keep only the highest.",
	usage: "levelmod boostmode <stack|highest>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.boostmode || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.boostmode(message, args || [], ctx);
	},
};
