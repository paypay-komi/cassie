const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "c139cc5d-9796-4ad4-a06c-c6831e16c7f5",
	name: "explore",
	aliases: ["burrowexplore"],
	description: "Explore a field. Some paths can empty your pocket.",
	usage: "explore [zone]",
});
