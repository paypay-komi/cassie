const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "b98d7ed0-a0b0-4f59-9729-d392636b8c69",
	name: "firstplace",
	parent: "levelmod",
	description: "Role worn by the top XP-holder.",
	usage: "levelmod firstplace <@role|off>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.firstplace || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.firstplace(message, args || [], ctx);
	},
};
