const { handlers, open, kinds } = require("../../../lib/levelmod/dispatch");

module.exports = {
	commandId: "49f1fd16-b8b1-432b-8aa0-0dad52f333eb",
	name: "bandefault",
	parent: "levelmod",
	description: "Default ban length and message-delete days.",
	usage: "levelmod bandefault <length|off> [delete days]",
	dmUse: false,
	async execute(message, args) {
		const kind = kinds.bandefault || "settings";
		const ctx = await open(message, kind);
		if (!ctx) return;
		return handlers.bandefault(message, args || [], ctx);
	},
};
