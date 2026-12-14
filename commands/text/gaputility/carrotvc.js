const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runCarrotVc } = require("../../../lib/utility/runRoom");

module.exports = defineCommand({
	commandId: "04edcd76-3924-45f4-a4ef-cde6876e3ce4",
	name: "carrotvc",
	aliases: ["paidvc"],
	description: "Spend server coins to open a temp voice channel.",
	dm: false,
	run: runCarrotVc,
});
