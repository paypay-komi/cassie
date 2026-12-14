module.exports = {
	commandId: "989b444e-e5f2-41b8-839a-9b2b329bfed5",
	name: "voicescale",
	parent: "levelmod",
	description: "Voice hops need a minimum crowd, with anti-AFK scaling.",
	usage: "levelmod voicescale <members> [afk on|off] [scale]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("voicescale", message, args);
	},
};
