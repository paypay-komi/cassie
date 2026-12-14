module.exports = {
	commandId: "7076732d-396b-48f0-acce-9dcca7f4a501",
	name: "voiceboard",
	parent: "levelmod",
	description: "Rank bunnies by time spent in voice.",
	usage: "levelmod voiceboard",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("voiceboard", message, args);
	},
};
