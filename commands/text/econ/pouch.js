const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "89a7034d-dd79-4691-abe7-26557024c440",
	name: "pouch",
	aliases: ["carrotbag"],
	description: "Use, sell, or gift items in your global pouch.",
	usage: "pouch [use|sell|gift] [item] [amount]",
});
