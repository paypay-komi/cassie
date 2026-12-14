const cmd = require("../../../lib/serverops/autoreactCmd");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "remove",
	parent: "autoreact",
	description: "Remove an auto-react rule.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["remove", ...args]);
	},
};
