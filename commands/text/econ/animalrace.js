const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "821ea9fc-abae-4163-836c-cc1dcf44f71e",
	name: "animalrace",
	aliases: ["racebet"],
	description: "Bet carrots on a bunny race.",
	usage: "animalrace [animal] [amount]",
});
