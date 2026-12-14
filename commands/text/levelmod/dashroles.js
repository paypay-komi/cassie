module.exports = {
	commandId: "f0e06eb3-9c54-4d50-b3cd-ac62293540a9",
	name: "dashroles",
	parent: "levelmod",
	description: "Roles that can edit settings without Manage Server.",
	usage: "levelmod dashroles <add|remove|list> [@role]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("dashroles", message, args);
	},
};
