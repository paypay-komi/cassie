module.exports = {
	commandId: "c7f0d927-ca31-43bb-ac16-8196b9170c3b",
	name: "setlevel",
	parent: "levelmod",
	description: "Set a bunny's exact level.",
	usage: "levelmod setlevel <@bunny> <level>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("setlevel", message, args);
	},
};
