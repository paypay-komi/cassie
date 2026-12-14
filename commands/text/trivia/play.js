const cmd = require("../../../lib/serverops/triviaCmd");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11d1",
	name: "play",
	parent: "trivia",
	description: "Start a trivia round.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["play", ...args]);
	},
};
