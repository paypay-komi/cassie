const cmd = require("../../../lib/serverops/autoreactCmd");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "add",
	parent: "autoreact",
	description: "Add an auto-react rule.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["add", ...args]);
	},
};
