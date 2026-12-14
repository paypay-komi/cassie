const cmd = require("../../../lib/serverops/countersCmd");

module.exports = {
	commandId: "b0000004-4d55-4a1e-9c31-0a6f8e2b11c5",
	name: "goal",
	parent: "counters",
	description: "Set a counter goal.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["goal", ...args]);
	},
};
