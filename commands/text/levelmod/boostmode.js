module.exports = {
	commandId: "5ba11729-3d71-4023-8ab4-981a9b03a863",
	name: "boostmode",
	parent: "levelmod",
	description: "Stack hop boosters, or keep only the highest.",
	usage: "levelmod boostmode <stack|highest>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("boostmode", message, args);
	},
};
