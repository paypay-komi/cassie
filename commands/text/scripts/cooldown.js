const cmd = require("../../../lib/serverops/scriptsCmd");

module.exports = {
	commandId: "b0000008-4d55-4a1e-9c31-0a6f8e2b11c6",
	name: "cooldown",
	parent: "scripts",
	description: "Set script cooldown.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["cooldown", ...args]);
	},
};
