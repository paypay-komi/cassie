const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "9b7dbbd7-8a9d-4c48-ba63-a17892404850",
	name: "warren",
	aliases: ["serverstash"],
	description: "Community item storage, role access, and a log.",
	usage: "warren [deposit|take|role|log]",
});
