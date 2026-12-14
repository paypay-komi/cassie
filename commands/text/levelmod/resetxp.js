const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "fa369801-a3ee-4672-8bca-e8033673a044",
	name: "resetxp",
	parent: "levelmod",
	description: "Reset one user or the whole server. Stats can stay.",
	usage: "levelmod resetxp <@user|server> [keep]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.resetxp || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.resetxp(message, args || [], ctx);
	},
};
