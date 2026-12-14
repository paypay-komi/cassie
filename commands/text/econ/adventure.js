const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "c2627892-146a-4fa0-a462-7330883338d7",
	name: "adventure",
	aliases: ["burrowadv"],
	description: "Adventure a cavern or the Babel stair.",
	usage: "adventure [zone]",
});
