const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runSupportLink } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "d0c6d83a-9359-4d76-b004-d9718059e587",
	name: "hopsupport",
	aliases: ["burrowsupport"],
	description: "Link to the support server page.",
	dm: true,
	run: runSupportLink,
});
