module.exports = {
	commandId: "6fc93897-1e28-4012-94ce-ae5c9fd1d0bb",
	name: "effort",
	parent: "levelmod",
	description: "Longer messages and pictures earn extra hops.",
	usage: "levelmod effort <on|off> [chars] [image bonus]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("effort", message, args);
	},
};
