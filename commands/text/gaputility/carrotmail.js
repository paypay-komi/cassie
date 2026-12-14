const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runFeedback } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "0a240ce8-4009-4ab7-a462-96f2d11c9a1a",
	name: "carrotmail",
	aliases: ["hopfeedback"],
	description: "Send feedback to the burrow.",
	dm: true,
	run: runFeedback,
});
