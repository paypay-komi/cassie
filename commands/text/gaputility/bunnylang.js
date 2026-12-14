const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runLang } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "46177824-0ed3-4396-acc3-2117f4c7181f",
	name: "bunnylang",
	aliases: ["hoplang"],
	description: "Set Cassie's language for you or this server.",
	dm: true,
	run: runLang,
});
