const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runServerSplash } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "8303d036-082b-4814-be00-66f935628833",
	name: "serversplash",
	aliases: ["burrowsplash"],
	description: "Show the server discovery splash.",
	dm: false,
	run: runServerSplash,
});
