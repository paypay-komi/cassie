const cmd = require("../../../lib/serverops/autoreactCmd");

module.exports = {
	commandId: "b0000004-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "channel",
	parent: "autoreact",
	description: "Limit an auto-react to channels.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["channel", ...args]);
	},
};
