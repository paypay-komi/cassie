const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runRoleMembers } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "cbbedc2f-567b-4976-a8ec-a068996fed72",
	name: "rolemembers",
	aliases: ["hoprole"],
	description: "List members of a role.",
	dm: false,
	run: runRoleMembers,
});
