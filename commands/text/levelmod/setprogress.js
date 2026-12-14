module.exports = {
	commandId: "a3fce2eb-b77a-4bae-bac0-9f0fe1591b71",
	name: "setprogress",
	parent: "levelmod",
	description: "Set how far a bunny is through their current level.",
	usage: "levelmod setprogress <@bunny> <hops>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("setprogress", message, args);
	},
};
