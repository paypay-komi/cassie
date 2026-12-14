const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runJumbo } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "c547e624-45ee-4cc4-88ec-9a0ad4d839cc",
	name: "jumbo",
	aliases: ["hopemoji"],
	description: "Enlarge a custom emoji.",
	dm: true,
	run: runJumbo,
});
