module.exports = {
	commandId: "6d1d2e16-1d39-46cf-bd54-5d24897cad8c",
	name: "wordxp",
	parent: "levelmod",
	description: "Earn hops per word instead of a flat nibble.",
	usage: "levelmod wordxp <on|off> [per word]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("wordxp", message, args);
	},
};
