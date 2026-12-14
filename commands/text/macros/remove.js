const cmd = require("../../../lib/serverops/macrosCmd");

module.exports = {
	commandId: "b0000004-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "remove",
	parent: "macros",
	description: "Remove a macro.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["remove", ...args]);
	},
};
