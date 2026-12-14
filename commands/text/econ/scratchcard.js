const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "fb812d5a-fd39-4b83-b401-123c62ed73f5",
	name: "scratchcard",
	aliases: ["petscratch"],
	description: "Scratch a card. A pet improves the odds.",
	usage: "scratchcard",
});
