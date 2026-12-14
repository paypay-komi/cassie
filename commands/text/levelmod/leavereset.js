module.exports = {
	commandId: "ca971d1e-e65a-43f6-a96d-2591e5080ed2",
	name: "leavereset",
	parent: "levelmod",
	description: "Clear hops when a bunny leaves.",
	usage: "levelmod leavereset <on|off>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("leavereset", message, args);
	},
};
