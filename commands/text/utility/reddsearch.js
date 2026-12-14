const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runRedditSearch } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "8d9d5812-1e53-43a9-b44b-faa87b449e09",
	name: "reddsearch",
	aliases: ["hopreddit"],
	description: "Search Reddit posts.",
	dm: true,
	run: runRedditSearch,
});
