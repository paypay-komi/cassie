const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "9bdcfc8f-c20c-4654-b4d2-9b8bf8574a59",
	name: "weekboard",
	parent: "levelmod",
	description: "This week's server board.",
	usage: "levelmod weekboard",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.weekboard || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.weekboard(message, args || [], ctx);
	},
};
