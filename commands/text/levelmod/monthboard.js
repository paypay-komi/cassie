module.exports = {
	commandId: "4c3623f4-bbec-405b-8415-c45658683538",
	name: "monthboard",
	parent: "levelmod",
	description: "This month's burrow board.",
	usage: "levelmod monthboard",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("monthboard", message, args);
	},
};
