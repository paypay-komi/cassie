const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runRoleLadder } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "2083bc0e-d548-4cb0-9874-a5c01c60893a",
	name: "roleladder",
	aliases: ["hoproles"],
	description: "List roles in hierarchy order.",
	dm: false,
	run: runRoleLadder,
});
