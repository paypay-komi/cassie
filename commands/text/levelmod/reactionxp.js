const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "3869c506-daaf-4e76-8423-14b5299eb89b",
	name: "reactionxp",
	parent: "levelmod",
	description: "Turn reaction XP on for giving and receiving.",
	usage: "levelmod reactionxp <on|off>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.reactionxp || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.reactionxp(message, args || [], ctx);
	},
};
