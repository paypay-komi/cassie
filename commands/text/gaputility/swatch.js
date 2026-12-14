const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runSwatch } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "1b549af3-ce5a-48aa-8b72-c0d63c3cedd8",
	name: "swatch",
	aliases: ["hopcolor"],
	description: "Preview a hex colour.",
	dm: true,
	run: runSwatch,
});
