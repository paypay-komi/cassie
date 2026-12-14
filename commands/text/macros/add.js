const cmd = require("../../../lib/serverops/macrosCmd");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "add",
	parent: "macros",
	description: "Create or update a macro.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["add", ...args]);
	},
};
