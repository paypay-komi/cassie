const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "03acabfc-560c-4392-a09e-4cb88857741b",
	name: "maxlevel",
	parent: "levelmod",
	description: "Cap how high XP can climb.",
	usage: "levelmod maxlevel <number|off>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.maxlevel || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.maxlevel(message, args || [], ctx);
	},
};
