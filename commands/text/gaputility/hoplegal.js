const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runLegalLink } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "38e9fb61-5626-426c-a260-fb26a136268e",
	name: "hoplegal",
	aliases: ["burrowrules"],
	description: "Links to the terms and privacy pages.",
	dm: true,
	run: runLegalLink,
});
