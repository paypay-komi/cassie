const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "8f16592e-02a3-4770-bf26-8b7a87830615",
	name: "globalshop",
	aliases: ["toolshop"],
	description: "Buy tools, eggs, and upgrades with global carrots.",
	usage: "globalshop [buy <sku>]",
});
