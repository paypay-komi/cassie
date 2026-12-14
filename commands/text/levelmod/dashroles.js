const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "f0e06eb3-9c54-4d50-b3cd-ac62293540a9",
	name: "dashroles",
	parent: "levelmod",
	description: "Roles that can edit settings without Manage Server.",
	usage: "levelmod dashroles <add|remove|list> [@role]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.dashroles || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.dashroles(message, args || [], ctx);
	},
};
