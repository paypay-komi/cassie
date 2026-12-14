module.exports = {
	commandId: "f8431fb1-8671-4772-8cf7-2f3452968754",
	name: "curve",
	parent: "levelmod",
	description: "Pick a hop curve: linear, exponential, flat, or legacy.",
	usage: "levelmod curve <kind> [multiplier]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("curve", message, args);
	},
};
