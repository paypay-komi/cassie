const cmd = require("../../../lib/serverops/scheduleCmd");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c9",
	name: "add",
	parent: "schedule",
	description: "Add a schedule.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["add", ...args]);
	},
};
