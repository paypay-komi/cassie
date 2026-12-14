module.exports = {
	commandId: "bb57b90d-ffbc-40d7-b5ac-42296a36c597",
	name: "xptoggle",
	parent: "levelmod",
	description: "Toggle hops in threads, forums, voice-text, and slash commands.",
	usage: "levelmod xptoggle <threads|forums|voice|slash> <on|off>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("xptoggle", message, args);
	},
};
