const cmd = require("../../../lib/serverops/alertsCmd");

module.exports = {
	commandId: "b0000009-4d55-4a1e-9c31-0a6f8e2b11c4",
	name: "every",
	parent: "alerts",
	description: "Set check interval.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["every", ...args]);
	},
};
