const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runDecode } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "340ef570-cd9d-4564-8ae6-86533f6e9ea0",
	name: "b64dec",
	aliases: ["hopdecode"],
	description: "Decode base64 text.",
	dm: true,
	run: runDecode,
});
