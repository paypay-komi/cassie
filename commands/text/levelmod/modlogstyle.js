module.exports = {
	commandId: "41ebce2a-11b2-4bd4-ab3e-fa840b48247e",
	name: "modlogstyle",
	parent: "levelmod",
	description: "Mod log as an embed or plain text.",
	usage: "levelmod modlogstyle <embed|plain|channel> ...",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("modlogstyle", message, args);
	},
};
