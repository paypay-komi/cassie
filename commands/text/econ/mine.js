const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "5e986c72-6b5d-440e-854c-023a63c661a6",
	name: "mine",
	aliases: ["burrowmine"],
	description: "Mine a burrow zone with a pickaxe.",
	usage: "mine [zone]",
});
