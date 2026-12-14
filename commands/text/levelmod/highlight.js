module.exports = {
	commandId: "d0f70d5d-c190-4855-b648-2880321f25de",
	name: "highlight",
	parent: "levelmod",
	description: "Auto-post weekly or monthly top-10 hop highlights.",
	usage: "levelmod highlight <weekly|monthly|channel> ...",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("highlight", message, args);
	},
};
