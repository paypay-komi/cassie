module.exports = {
	commandId: "4e535439-54b3-4a71-ac6d-10746cf53436",
	name: "modroles",
	parent: "levelmod",
	description: "Staff roles that can use mod hops.",
	usage: "levelmod modroles <add|remove|list> [@role]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("modroles", message, args);
	},
};
