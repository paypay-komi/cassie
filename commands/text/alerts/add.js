const cmd = require("../../../lib/serverops/alertsCmd");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c4",
	name: "add",
	parent: "alerts",
	description: "Add or update an alert.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["add", ...args]);
	},
};
