module.exports = {
	commandId: "4f7c0594-48f1-4b8e-82a7-23b11bd1c3f5",
	name: "mutelist",
	parent: "levelmod",
	description: "List active mutes.",
	usage: "levelmod mutelist",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("mutelist", message, args);
	},
};
