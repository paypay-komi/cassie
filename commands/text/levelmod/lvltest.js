module.exports = {
	commandId: "7c2d74c8-f4ed-48c8-b321-b78fd525b449",
	name: "lvltest",
	parent: "levelmod",
	description: "Preview the level-up message, with a test button.",
	usage: "levelmod lvltest",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("lvltest", message, args);
	},
};
