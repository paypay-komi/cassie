module.exports = {
	commandId: "a904ac92-6cbb-4d1e-85f3-01a6ed47f0c3",
	name: "clearwarns",
	parent: "levelmod",
	description: "Clear every warning for a bunny.",
	usage: "levelmod clearwarns <@bunny>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("clearwarns", message, args);
	},
};
