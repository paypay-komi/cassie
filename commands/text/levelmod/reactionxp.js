module.exports = {
	commandId: "3869c506-daaf-4e76-8423-14b5299eb89b",
	name: "reactionxp",
	parent: "levelmod",
	description: "Turn reaction hops on for giving and receiving.",
	usage: "levelmod reactionxp <on|off>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("reactionxp", message, args);
	},
};
