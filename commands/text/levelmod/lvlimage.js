const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "d9638c42-0eaa-46a3-9a2b-7fb640f94b69",
	name: "lvlimage",
	parent: "levelmod",
	description: "Attach a XP card when someone levels up.",
	usage: "levelmod lvlimage <on|off>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.lvlimage || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.lvlimage(message, args || [], ctx);
	},
};
