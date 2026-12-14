const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "70f98705-9907-4e4d-85e9-7f1162355f82",
	name: "burrowseason",
	aliases: ["econseason"],
	description: "This season's zone and its hop.",
	usage: "burrowseason [enter]",
});
