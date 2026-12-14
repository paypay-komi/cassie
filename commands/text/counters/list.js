const cmd = require("../../../lib/serverops/countersCmd");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11c5",
	name: "list",
	parent: "counters",
	description: "List counters.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["list", ...args]);
	},
};
