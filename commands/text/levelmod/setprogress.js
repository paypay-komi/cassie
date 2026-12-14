const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "a3fce2eb-b77a-4bae-bac0-9f0fe1591b71",
	name: "setprogress",
	parent: "levelmod",
	description: "Set how far a user is through their current level.",
	usage: "levelmod setprogress <@user> <hops>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.setprogress || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.setprogress(message, args || [], ctx);
	},
};
