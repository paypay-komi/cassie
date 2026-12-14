const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "989b444e-e5f2-41b8-839a-9b2b329bfed5",
	name: "voicescale",
	parent: "levelmod",
	description: "Voice XP need a minimum crowd, with anti-AFK scaling.",
	usage: "levelmod voicescale <members> [afk on|off] [scale]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.voicescale || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.voicescale(message, args || [], ctx);
	},
};
