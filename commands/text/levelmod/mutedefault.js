const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "2193ff38-ab5f-420e-8545-65df40543daf",
	name: "mutedefault",
	parent: "levelmod",
	description: "Default mute length used by softmute.",
	usage: "levelmod mutedefault <length>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.mutedefault || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.mutedefault(message, args || [], ctx);
	},
};
