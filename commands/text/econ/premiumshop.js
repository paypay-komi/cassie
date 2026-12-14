const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "272f7088-2b10-4841-9b6d-12a87a665db9",
	name: "premiumshop",
	aliases: ["nekoshop"],
	description: "Spend fluff, the premium burrow currency.",
	usage: "premiumshop [buy <sku>]",
});
