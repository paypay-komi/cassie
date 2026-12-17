const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "66e0f550-824b-4c12-9b5e-314e112618af",
	name: "voteboost",
	parent: "levelmod",
	description: "Temporary XP boost after voting for Cassie.",
	usage: "levelmod voteboost <on|off> [multiplier] [minutes]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.voteboost || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.voteboost(message, args || [], ctx);
	},
};
