const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "4c3623f4-bbec-405b-8415-c45658683538",
	name: "monthboard",
	parent: "levelmod",
	description: "This month's server board.",
	usage: "levelmod monthboard",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.monthboard || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.monthboard(message, args || [], ctx);
	},
};
