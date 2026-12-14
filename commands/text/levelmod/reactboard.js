module.exports = {
	commandId: "b9cf0e0d-d6c2-400d-bf5a-56224037870f",
	name: "reactboard",
	parent: "levelmod",
	description: "Leaderboard of reaction hops.",
	usage: "levelmod reactboard",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("reactboard", message, args);
	},
};
