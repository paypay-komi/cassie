const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "7b7f12c0-3cb4-48fe-96c5-14fcc17c246c",
	name: "iteminfo",
	aliases: ["carrotitem"],
	description: "Look up an item in the global carrot catalogue.",
	usage: "iteminfo [name]",
});
