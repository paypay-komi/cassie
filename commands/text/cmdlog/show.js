const cmd = require("../../../lib/serverops/cmdlogCmd");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "show",
	parent: "cmdlog",
	description: "Show log settings.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["show", ...args]);
	},
};
