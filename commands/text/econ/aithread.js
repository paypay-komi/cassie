const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "c2413a3d-b111-42e1-b914-21f9800f3453",
	name: "aithread",
	aliases: ["chatthread"],
	description: "Open an AI chat thread or a DM session.",
	usage: "aithread [open|say|dm|end]",
});
