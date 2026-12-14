const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "d0eb2816-cfb7-480f-943d-08a9e0ccac81",
	name: "xpsource",
	parent: "levelmod",
	description: "Set min, max, and cooldown for a XP source.",
	usage: "levelmod xpsource <text|voice|reaction given|reaction received> <min> <max> <seconds>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.xpsource || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.xpsource(message, args || [], ctx);
	},
};
