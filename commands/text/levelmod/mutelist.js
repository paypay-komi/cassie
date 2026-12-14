const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "4f7c0594-48f1-4b8e-82a7-23b11bd1c3f5",
	name: "mutelist",
	parent: "levelmod",
	description: "List active mutes.",
	usage: "levelmod mutelist",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.mutelist || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.mutelist(message, args || [], ctx);
	},
};
