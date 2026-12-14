const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runInvitePeek } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "e25cb73d-a215-4f11-aa0a-5e174d03b40f",
	name: "peekinvite",
	aliases: ["hoppeek"],
	description: "Peek at an invite before joining.",
	dm: true,
	run: runInvitePeek,
});
