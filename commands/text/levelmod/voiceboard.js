const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "7076732d-396b-48f0-acce-9dcca7f4a501",
	name: "voiceboard",
	parent: "levelmod",
	description: "Rank members by time spent in voice.",
	usage: "levelmod voiceboard",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.voiceboard || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.voiceboard(message, args || [], ctx);
	},
};
