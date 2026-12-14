const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runRgb } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "546f1739-78e0-4e1f-9f8e-247a054eade1",
	name: "rgbhex",
	aliases: ["hoprgb"],
	description: "Turn RGB into hex.",
	dm: true,
	run: runRgb,
});
