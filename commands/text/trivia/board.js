const cmd = require("../../../lib/serverops/triviaCmd");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11d1",
	name: "board",
	parent: "trivia",
	description: "Show the trivia board.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["board", ...args]);
	},
};
