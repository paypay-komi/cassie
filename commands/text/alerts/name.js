const cmd = require("../../../lib/serverops/alertsCmd");

module.exports = {
	commandId: "b0000006-4d55-4a1e-9c31-0a6f8e2b11c4",
	name: "name",
	parent: "alerts",
	description: "Set alert display name.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["name", ...args]);
	},
};
