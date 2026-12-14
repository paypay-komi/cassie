const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runKick } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "f71828bc-6460-4db7-b292-d7109980c9fa",
	name: "kickchannel",
	aliases: ["kicklook"],
	description: "Look up a Kick channel.",
	dm: true,
	run: runKick,
});
