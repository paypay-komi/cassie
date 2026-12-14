const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "3f80092d-8480-45a1-98f3-96eb2afdc461",
	name: "bannerpull",
	aliases: ["fluffbanner"],
	description: "Pull the meadow banner with fluff.",
	usage: "bannerpull [meadow] [count]",
});
