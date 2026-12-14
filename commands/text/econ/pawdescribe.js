const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "91aff6ba-d5d2-478a-9ff5-8288b1bb17e8",
	name: "pawdescribe",
	aliases: ["describeimg"],
	description: "Describe an attached image with the local model.",
	usage: "pawdescribe",
	images: true,
});
