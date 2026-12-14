const cmd = require("../../../lib/serverops/cmdlogCmd");

module.exports = {
	commandId: "b0000006-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "ignore",
	parent: "cmdlog",
	description: "Ignore a channel or role.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["ignore", ...args]);
	},
};
