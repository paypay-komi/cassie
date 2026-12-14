module.exports = {
	commandId: "66906e5a-5dba-4c87-b592-e1a94215ed51",
	name: "punishlist",
	parent: "levelmod",
	description: "List active punishments.",
	usage: "levelmod punishlist",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("punishlist", message, args);
	},
};
