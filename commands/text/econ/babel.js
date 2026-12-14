const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "298b3d30-51f1-4dd2-9f5d-7a589b5c8fda",
	name: "babel",
	aliases: ["towerbabel"],
	description: "Tower of Babel floor and where unlocks are posted.",
	usage: "babel [channel #channel|off]",
});
