const cmd = require("../../../lib/serverops/scheduleCmd");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11c9",
	name: "remove",
	parent: "schedule",
	description: "Remove a schedule.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["remove", ...args]);
	},
};
