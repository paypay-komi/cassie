const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "0e6968a0-2e58-4c24-958e-2a62bbd3b29b",
	name: "caseproof",
	parent: "levelmod",
	description: "Attach a proof picture to a case.",
	usage: "levelmod caseproof <number>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.caseproof || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.caseproof(message, args || [], ctx);
	},
};
