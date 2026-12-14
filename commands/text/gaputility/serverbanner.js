const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runServerBanner } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "f0cfef47-ee67-4f40-b877-5c7a06166f00",
	name: "serverbanner",
	aliases: ["burrowbanner"],
	description: "Show the server banner.",
	dm: false,
	run: runServerBanner,
});
