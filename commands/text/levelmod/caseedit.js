module.exports = {
	commandId: "870cd37c-5035-4a6e-996c-d5e60877e4cd",
	name: "caseedit",
	parent: "levelmod",
	description: "Edit or delete a moderation case.",
	usage: "levelmod caseedit <number> <reason|delete>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("caseedit", message, args);
	},
};
