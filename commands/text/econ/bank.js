const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "f4f0b562-6668-4cfd-9192-9a22867d1a40",
	name: "bank",
	aliases: ["burrowbank"],
	description: "Deposit or withdraw carrots. Bank capacity grows with hops (XP).",
	usage: "bank [deposit|withdraw|info] [amount|all]",
});
