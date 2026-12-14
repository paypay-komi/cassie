module.exports = {
	commandId: "ab4e2df2-16a8-4832-810e-2f8e1279ed0e",
	name: "unwarn",
	parent: "levelmod",
	description: "Remove a single warning case.",
	usage: "levelmod unwarn <@bunny> [case]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("unwarn", message, args);
	},
};
