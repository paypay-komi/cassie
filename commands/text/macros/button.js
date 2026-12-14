const cmd = require("../../../lib/serverops/macrosCmd");

module.exports = {
	commandId: "b0000005-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "button",
	parent: "macros",
	description: "Attach a button key.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["button", ...args]);
	},
};
