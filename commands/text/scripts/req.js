const cmd = require("../../../lib/serverops/scriptsCmd");

module.exports = {
	commandId: "b0000006-4d55-4a1e-9c31-0a6f8e2b11c6",
	name: "req",
	parent: "scripts",
	description: "Set script requirements.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["req", ...args]);
	},
};
