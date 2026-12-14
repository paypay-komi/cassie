const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "32a14524-a07d-4e3f-ba1a-981d1696516a",
	name: "fish",
	aliases: ["burrowfish"],
	description: "Fish a pond with a rod.",
	usage: "fish [zone]",
});
