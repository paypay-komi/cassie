const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "da38edf6-07c1-467c-8238-156def21c08e",
	name: "chatsum",
	aliases: ["channelsum"],
	description: "Summarise this channel's recent chat.",
	usage: "chatsum [count]",
	history: true,
});
