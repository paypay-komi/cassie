const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runGithub } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "173dc860-946f-4783-8399-c27737ff7905",
	name: "ghprofile",
	aliases: ["hopgithub"],
	description: "Look up a GitHub profile.",
	dm: true,
	run: runGithub,
});
