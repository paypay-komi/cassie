const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runYtSearch } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "c989b487-ede1-4b58-b997-d9e87fcbfa2d",
	name: "ytsearch",
	aliases: ["hopyoutube"],
	description: "Search YouTube.",
	dm: true,
	run: runYtSearch,
});
