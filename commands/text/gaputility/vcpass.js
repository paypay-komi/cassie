const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runVcPass } = require("../../../lib/utility/runRoom");

module.exports = defineCommand({
	commandId: "9440354c-5598-4ea8-bd44-d61cfcdcbb72",
	name: "vcpass",
	aliases: ["burrowpass"],
	description: "Password-gate a voice channel.",
	dm: false,
	run: runVcPass,
});
