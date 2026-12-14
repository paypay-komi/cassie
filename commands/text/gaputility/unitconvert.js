const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runUnits } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "52ffa0f4-270d-4841-8acf-9a0c1735f607",
	name: "unitconvert",
	aliases: ["hopunits"],
	description: "Convert length, mass, temperature, volume, speed, time, data, or area.",
	dm: true,
	run: runUnits,
});
