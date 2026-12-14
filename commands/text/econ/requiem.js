const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "bf8c2e6b-edb7-4fe3-8915-b1efbad1b88b",
	name: "requiem",
	aliases: ["bunvault"],
	description: "Personal vault. Store items outside your pouch.",
	usage: "requiem [store|take] [item] [amount]",
});
