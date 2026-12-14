module.exports = {
	commandId: "03acabfc-560c-4392-a09e-4cb88857741b",
	name: "maxlevel",
	parent: "levelmod",
	description: "Cap how high hops can climb.",
	usage: "levelmod maxlevel <number|off>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("maxlevel", message, args);
	},
};
