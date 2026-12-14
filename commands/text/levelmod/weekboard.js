module.exports = {
	commandId: "9bdcfc8f-c20c-4654-b4d2-9b8bf8574a59",
	name: "weekboard",
	parent: "levelmod",
	description: "This week's burrow board.",
	usage: "levelmod weekboard",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("weekboard", message, args);
	},
};
