const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "bf107419-8c95-4234-9b1f-d1edf2b51c18",
	name: "cooldowns",
	aliases: ["hopcds"],
	description: "Show which hops are still resting.",
	usage: "cooldowns",
});
