const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "304e5484-8d1c-4f0d-beea-2ada1e6065a9",
	name: "levelhop",
	aliases: ["econlevel"],
	description: "Post hop level-ups in a channel.",
	usage: "levelhop [#channel|off]",
});
