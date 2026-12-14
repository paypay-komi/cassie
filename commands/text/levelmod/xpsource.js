module.exports = {
	commandId: "d0eb2816-cfb7-480f-943d-08a9e0ccac81",
	name: "xpsource",
	parent: "levelmod",
	description: "Set min, max, and cooldown for a hop source.",
	usage: "levelmod xpsource <text|voice|reaction given|reaction received> <min> <max> <seconds>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("xpsource", message, args);
	},
};
