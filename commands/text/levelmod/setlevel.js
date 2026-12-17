const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "c7f0d927-ca31-43bb-ac16-8196b9170c3b",
	name: "setlevel",
	parent: "levelmod",
	description: "Set a user's exact level.",
	usage: "levelmod setlevel <@user> <level>",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.setlevel || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.setlevel(message, args || [], ctx);
	},
};
