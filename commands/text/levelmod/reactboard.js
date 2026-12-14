const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "b9cf0e0d-d6c2-400d-bf5a-56224037870f",
	name: "reactboard",
	parent: "levelmod",
	description: "Leaderboard of reaction XP.",
	usage: "levelmod reactboard",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.reactboard || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.reactboard(message, args || [], ctx);
	},
};
