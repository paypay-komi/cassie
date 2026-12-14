const cmd = require("../../../lib/serverops/scriptsCmd");

module.exports = {
	commandId: "b0000009-4d55-4a1e-9c31-0a6f8e2b11c6",
	name: "nsfw",
	parent: "scripts",
	description: "Toggle NSFW flag.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["nsfw", ...args]);
	},
};
