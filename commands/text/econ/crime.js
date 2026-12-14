const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "dc12a5ec-20d3-4010-bb43-5e44454cda11",
	name: "crime",
	aliases: ["burrowcrime"],
	description: "Risk a heist for carrots. Failure and danger hit your pocket.",
	usage: "crime",
});
