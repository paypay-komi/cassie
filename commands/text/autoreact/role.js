const cmd = require("../../../lib/serverops/autoreactCmd");

module.exports = {
	commandId: "b0000005-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "role",
	parent: "autoreact",
	description: "Limit an auto-react to roles.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["role", ...args]);
	},
};
