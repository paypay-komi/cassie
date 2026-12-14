const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "1c226396-d05e-48d9-b663-cf08975e1c91",
	name: "vanity",
	parent: "levelmod",
	description: "Public server board with a vanity link.",
	usage: "levelmod vanity <slug|off>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.vanity || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.vanity(message, args || [], ctx);
	},
};
