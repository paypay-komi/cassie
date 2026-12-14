const cmd = require("../../../lib/serverops/macrosCmd");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "run",
	parent: "macros",
	description: "Run a macro.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["run", ...args]);
	},
};
