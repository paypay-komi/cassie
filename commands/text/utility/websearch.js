const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runWebSearch } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "ebbc2645-515d-4128-90cc-b3c13393dd82",
	name: "websearch",
	aliases: ["hopsearch"],
	description: "Search the web.",
	dm: true,
	run: runWebSearch,
});
