const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "ca971d1e-e65a-43f6-a96d-2591e5080ed2",
	name: "leavereset",
	parent: "levelmod",
	description: "Clear XP when a user leaves.",
	usage: "levelmod leavereset <on|off>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.leavereset || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.leavereset(message, args || [], ctx);
	},
};
