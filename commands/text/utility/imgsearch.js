const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runImageSearch } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "8658d65d-21ca-49b1-a571-cb2fa9908e25",
	name: "imgsearch",
	aliases: ["hopimages"],
	description: "Search for pictures.",
	dm: true,
	run: runImageSearch,
});
