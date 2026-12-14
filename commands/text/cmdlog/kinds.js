const cmd = require("../../../lib/serverops/cmdlogCmd");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "kinds",
	parent: "cmdlog",
	description: "List log kinds.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["kinds", ...args]);
	},
};
