module.exports = {
	commandId: "1c226396-d05e-48d9-b663-cf08975e1c91",
	name: "vanity",
	parent: "levelmod",
	description: "Public burrow board with a vanity link.",
	usage: "levelmod vanity <slug|off>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("vanity", message, args);
	},
};
