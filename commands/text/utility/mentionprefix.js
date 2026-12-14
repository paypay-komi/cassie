const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runPrefix } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "5ebbad41-b282-4228-b7bf-97772c76b1d7",
	name: "mentionprefix",
	aliases: ["nameprefix"],
	description: "Let a mention or Cassie's name work as the prefix.",
	dm: false,
	run: runPrefix,
});
