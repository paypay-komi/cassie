const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runChannel } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "a8614dfd-8bf2-4cec-84d4-993c48868003",
	name: "channelcard",
	aliases: ["hopchannel"],
	description: "Show info about a channel.",
	dm: true,
	run: runChannel,
});
