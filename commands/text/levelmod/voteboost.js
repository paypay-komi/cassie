module.exports = {
	commandId: "66e0f550-824b-4c12-9b5e-314e112618af",
	name: "voteboost",
	parent: "levelmod",
	description: "Temporary hop boost after voting for Cassie.",
	usage: "levelmod voteboost <on|off> [multiplier] [minutes]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("voteboost", message, args);
	},
};
