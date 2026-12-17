const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "ab4e2df2-16a8-4832-810e-2f8e1279ed0e",
	name: "unwarn",
	parent: "levelmod",
	description: "Remove a single warning case.",
	usage: "levelmod unwarn <@user> [case]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.unwarn || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.unwarn(message, args || [], ctx);
	},
};
