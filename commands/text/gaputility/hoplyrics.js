const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runLyrics } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "054e1be5-b6e6-4eae-a4f0-a5520314ef7d",
	name: "hoplyrics",
	aliases: ["songwords"],
	description: "Look up song lyrics.",
	dm: true,
	run: runLyrics,
});
