const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "4e535439-54b3-4a71-ac6d-10746cf53436",
	name: "modroles",
	parent: "levelmod",
	description: "Staff roles that can use mod XP.",
	usage: "levelmod modroles <add|remove|list> [@role]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.modroles || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.modroles(message, args || [], ctx);
	},
};
