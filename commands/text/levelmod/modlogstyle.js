const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "41ebce2a-11b2-4bd4-ab3e-fa840b48247e",
	name: "modlogstyle",
	parent: "levelmod",
	description: "Mod log as an embed or plain text.",
	usage: "levelmod modlogstyle <embed|plain|channel> ...",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.modlogstyle || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.modlogstyle(message, args || [], ctx);
	},
};
