const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "a904ac92-6cbb-4d1e-85f3-01a6ed47f0c3",
	name: "clearwarns",
	parent: "levelmod",
	description: "Clear every warning for a user.",
	usage: "levelmod clearwarns <@user>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.clearwarns || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.clearwarns(message, args || [], ctx);
	},
};
