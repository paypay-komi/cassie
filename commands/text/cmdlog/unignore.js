const cmd = require("../../../lib/serverops/cmdlogCmd");

module.exports = {
	commandId: "b0000007-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "unignore",
	parent: "cmdlog",
	description: "Stop ignoring a channel or role.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["unignore", ...args]);
	},
};
