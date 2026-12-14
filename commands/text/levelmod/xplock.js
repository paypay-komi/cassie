module.exports = {
	commandId: "96fdb889-d431-4bbe-ba77-c38d4b993240",
	name: "xplock",
	parent: "levelmod",
	description: "Only the burrow owner can change or reset hops.",
	usage: "levelmod xplock <on|off>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("xplock", message, args);
	},
};
