const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "b38e76f6-376f-4f54-bb3e-d90ae7334982",
	name: "repair",
	aliases: ["mendtool"],
	description: "Repair a tool with carrots or a repair kit.",
	usage: "repair [tool]",
});
