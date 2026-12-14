const cmd = require("../../../lib/serverops/triviaCmd");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11d1",
	name: "categories",
	parent: "trivia",
	description: "List trivia categories.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["categories", ...args]);
	},
};
