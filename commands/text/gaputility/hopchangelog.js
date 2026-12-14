const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runChangesLink } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "6fa0be79-70e9-476a-a792-9cb9682d760f",
	name: "hopchangelog",
	aliases: ["burrownews"],
	description: "Link to Cassie's updates.",
	dm: true,
	run: runChangesLink,
});
