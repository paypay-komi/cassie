const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runTranslate } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "6ed31875-803d-45fa-8a9e-16722a06ad73",
	name: "translate",
	aliases: ["hopslate"],
	description: "Translate text into another language.",
	dm: true,
	run: runTranslate,
});
