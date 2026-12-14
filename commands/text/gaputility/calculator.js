const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runCalculator } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "5aecedb4-6250-4212-8692-ca9429a9e310",
	name: "calculator",
	aliases: ["hopmath"],
	description: "Hop through a maths problem.",
	dm: true,
	run: runCalculator,
});
