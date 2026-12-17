const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "f8431fb1-8671-4772-8cf7-2f3452968754",
	name: "curve",
	parent: "levelmod",
	description: "Pick a XP curve: linear, exponential, flat, or legacy.",
	usage: "levelmod curve <kind> [multiplier]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.curve || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.curve(message, args || [], ctx);
	},
};
