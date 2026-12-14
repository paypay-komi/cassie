const cmd = require("../../../lib/serverops/cmdlogCmd");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "channel",
	parent: "cmdlog",
	description: "Set the log channel.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["channel", ...args]);
	},
};
