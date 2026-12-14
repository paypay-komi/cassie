const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runVoteKick } = require("../../../lib/utility/runRoom");

module.exports = defineCommand({
	commandId: "5e55b4ce-f190-40a1-9a5e-40c38cf17614",
	name: "votekick",
	aliases: ["thumpkick"],
	description: "Vote to hop someone out of a voice channel.",
	dm: false,
	run: runVoteKick,
});
