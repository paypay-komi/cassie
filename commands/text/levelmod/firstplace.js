module.exports = {
	commandId: "b98d7ed0-a0b0-4f59-9729-d392636b8c69",
	name: "firstplace",
	parent: "levelmod",
	description: "Role worn by the top hop-holder.",
	usage: "levelmod firstplace <@role|off>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("firstplace", message, args);
	},
};
