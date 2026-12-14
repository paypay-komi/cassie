const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runServerIcon } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "699d0a4a-83dc-4341-a997-539d5205964b",
	name: "servericon",
	aliases: ["burrowicon"],
	description: "Show the server icon.",
	dm: false,
	run: runServerIcon,
});
