const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "75aa1080-09fc-43de-8623-491225185f03",
	name: "lvlembed",
	parent: "levelmod",
	description: "Send level-up announcements as an embed.",
	usage: "levelmod lvlembed <on|off> [hex]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.lvlembed || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.lvlembed(message, args || [], ctx);
	},
};
