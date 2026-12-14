const cmd = require("../../../lib/serverops/autoreactCmd");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "list",
	parent: "autoreact",
	description: "List auto-react rules.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["list", ...args]);
	},
};
