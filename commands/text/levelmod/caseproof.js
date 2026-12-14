module.exports = {
	commandId: "0e6968a0-2e58-4c24-958e-2a62bbd3b29b",
	name: "caseproof",
	parent: "levelmod",
	description: "Attach a proof picture to a case.",
	usage: "levelmod caseproof <number>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("caseproof", message, args);
	},
};
