module.exports = {
	commandId: "2193ff38-ab5f-420e-8545-65df40543daf",
	name: "mutedefault",
	parent: "levelmod",
	description: "Default mute length used by softmute.",
	usage: "levelmod mutedefault <length>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("mutedefault", message, args);
	},
};
