const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "c49287fe-8f46-4dde-a1c8-7d7a6febb911",
	name: "chop",
	aliases: ["woodchop"],
	description: "Chop a grove with an axe.",
	usage: "chop [zone]",
});
