const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "15e8ac36-0ed6-4ae1-9887-28a87b715e3d",
	name: "carrotlotto",
	aliases: ["nekoteria"],
	description: "Hourly global carrot lottery.",
	usage: "carrotlotto [buy [count]]",
});
