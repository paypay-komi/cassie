module.exports = {
	commandId: "fa369801-a3ee-4672-8bca-e8033673a044",
	name: "resetxp",
	parent: "levelmod",
	description: "Reset one bunny or the whole burrow. Stats can stay.",
	usage: "levelmod resetxp <@bunny|server> [keep]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("resetxp", message, args);
	},
};
