const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runPassword } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "e91cbe3e-71e1-4b6f-b967-3acad40a392d",
	name: "genpass",
	aliases: ["carrotpass"],
	description: "Make a secure password.",
	dm: true,
	run: runPassword,
});
