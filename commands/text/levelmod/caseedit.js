const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "870cd37c-5035-4a6e-996c-d5e60877e4cd",
	name: "caseedit",
	parent: "levelmod",
	description: "Edit or delete a moderation case.",
	usage: "levelmod caseedit <number> <reason|delete>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.caseedit || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.caseedit(message, args || [], ctx);
	},
};
