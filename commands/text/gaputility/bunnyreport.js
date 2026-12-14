const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runReport } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "14adefbc-258b-40c6-a4e5-a9f15629761c",
	name: "bunnyreport",
	aliases: ["hopreport"],
	description: "Report a user or server.",
	dm: true,
	run: runReport,
});
